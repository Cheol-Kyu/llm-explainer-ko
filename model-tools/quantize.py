"""양자화 후보 생성. 사용: python quantize.py

A  INT8 동적 양자화(MatMul, per-tensor) + wte INT8(행별)
A2 INT8 동적 양자화(MatMul, per-channel) + wte INT8(행별)
B  4비트 가중치(MatMulNBits, block 32, 대칭) + wte INT8(행별)
C  FP16 (비교용)

wte 는 Gather(토큰 임베딩)와 Gemm(점수 계산)이 함께 쓰므로 ORT 기본 Gather 양자화를 쓰면
FP32 사본이 남는다. 대신 wte 를 INT8 1개로 저장하고 DequantizeLinear 출력 하나를 두 노드가 공유한다.
"""
import numpy as np
import onnx
from onnx import TensorProto, helper, numpy_helper

from common import BUILD

FP32 = BUILD / "kogpt2-explainer.fp32.onnx"
FP32_WTEQ = BUILD / "kogpt2-explainer.fp32-wteq.onnx"   # wte 만 INT8, 나머지 FP32

# 주의: ORT quantize_dynamic 의 replace_gemm_with_matmul 은 Gemm(transB=1)의 B 가 초기값이면
# "다른 노드가 쓰지 않는다"고 가정하고 제자리에서 전치한다. wte 는 Gather 도 쓰므로 임베딩이 깨진다.
# 그래서 wte 를 먼저 DequantizeLinear 출력으로 바꿔 두고(초기값이 아니게) 양자화기를 돌린다.


def wte_int8(path):
    m = onnx.load(str(path))
    g = m.graph
    wte = next((i for i in g.initializer if list(i.dims) == [51200, 768] and i.data_type == TensorProto.FLOAT), None)
    assert wte is not None, "FP32 wte 를 찾지 못함"
    w = numpy_helper.to_array(wte)
    scale = (np.abs(w).max(axis=1) / 127.0).astype(np.float32)
    scale[scale == 0] = 1.0
    q = np.clip(np.round(w / scale[:, None]), -127, 127).astype(np.int8)
    name = wte.name
    g.initializer.remove(wte)
    g.initializer.extend([numpy_helper.from_array(q, name + "_q"),
                          numpy_helper.from_array(scale, name + "_scale"),
                          numpy_helper.from_array(np.zeros(51200, np.int8), name + "_zp")])
    g.node.insert(0, helper.make_node("DequantizeLinear", [name + "_q", name + "_scale", name + "_zp"],
                                      [name], name="wte_dequant", axis=0))
    onnx.save(m, str(path))


def prep():
    import shutil
    shutil.copy(FP32, FP32_WTEQ)
    wte_int8(FP32_WTEQ)


def check_wte_consumers(path):
    """wte 를 쓰는 Gather 2개와 점수 계산 노드가 모두 같은 DequantizeLinear 출력을 받는지 확인."""
    m = onnx.load(str(path))
    name = "model.transformer.wte.weight"
    users = [(n.op_type, n.name) for n in m.graph.node if name in n.input]
    assert sum(t == "Gather" for t, _ in users) == 2, users
    assert len(users) == 3, users


def restore_lm_head_gemm(path):
    """ORT 가 넣은 Transpose + MatMul(점수 계산)을 다시 Gemm(transB=1) 하나로 되돌린다.
    (그대로 두면 ORT 1.20 그래프 최적화 단계에서 비정상 종료가 발생함)"""
    m = onnx.load(str(path))
    g = m.graph
    tr = next((n for n in g.node if n.name == "lm_head_tied_Transpose"), None)
    if tr is None:
        return
    mm = next(n for n in g.node if n.name == "lm_head_tied_MatMul")
    idx = list(g.node).index(mm)
    gemm = helper.make_node("Gemm", [mm.input[0], tr.input[0]], list(mm.output), name="lm_head_tied", transB=1)
    g.node.remove(mm)
    g.node.insert(idx, gemm)
    g.node.remove(tr)
    onnx.save(m, str(path))


def make_a(per_channel, out):
    from onnxruntime.quantization import QuantType, quantize_dynamic
    quantize_dynamic(str(FP32_WTEQ), str(out), op_types_to_quantize=["MatMul"],
                     per_channel=per_channel, weight_type=QuantType.QInt8)
    restore_lm_head_gemm(out)
    check_wte_consumers(out)


def make_b(out):
    from onnxruntime.quantization import matmul_nbits_quantizer as mq  # ORT 1.23: 이름 변경
    m = onnx.load(str(FP32_WTEQ))
    qz = mq.MatMulNBitsQuantizer(m, algo_config=mq.DefaultWeightOnlyQuantConfig(block_size=32, is_symmetric=True, bits=4))
    qz.process()
    qz.model.save_model_to_file(str(out), use_external_data_format=False)
    check_wte_consumers(out)


def make_d(out, src=None):
    """가중치만 INT8(출력 채널별 대칭), 계산은 FP32 (W8A32). 활성값은 양자화하지 않는다."""
    m = onnx.load(str(src or FP32_WTEQ))
    g = m.graph
    inits = {i.name: i for i in g.initializer}
    new_nodes = []
    n_q = 0
    for node in list(g.node):
        if node.op_type != "MatMul" or node.input[1] not in inits:
            continue
        t = inits[node.input[1]]
        if len(t.dims) != 2:
            continue
        w = numpy_helper.to_array(t)
        scale = (np.abs(w).max(axis=0) / 127.0).astype(np.float32)
        scale[scale == 0] = 1.0
        q = np.clip(np.round(w / scale[None, :]), -127, 127).astype(np.int8)
        name = t.name
        g.initializer.remove(t)
        del inits[name]
        g.initializer.extend([numpy_helper.from_array(q, name + "_q"),
                              numpy_helper.from_array(scale, name + "_scale"),
                              numpy_helper.from_array(np.zeros(w.shape[1], np.int8), name + "_zp")])
        new_nodes.append(helper.make_node("DequantizeLinear", [name + "_q", name + "_scale", name + "_zp"],
                                          [name], name=name + "_dequant", axis=1))
        n_q += 1
    for n in reversed(new_nodes):
        g.node.insert(0, n)
    print("  weight-only int8 MatMul:", n_q)
    onnx.save(m, str(out))
    check_wte_consumers(out)


def make_f(out, sensitive=("mlp/c_proj",)):
    """F(혼합): 대부분의 MatMul 은 동적 INT8(빠름), 활성값 이상치에 민감한 층만 가중치만 INT8(W8A32)."""
    from onnxruntime.quantization import QuantType, quantize_dynamic
    m = onnx.load(str(FP32_WTEQ))
    excl = [n.name for n in m.graph.node if n.op_type == "MatMul" and any(k in n.name for k in sensitive)]
    tmp = BUILD / "tmp-f.onnx"
    quantize_dynamic(str(FP32_WTEQ), str(tmp), op_types_to_quantize=["MatMul"], per_channel=False,
                     weight_type=QuantType.QInt8, nodes_to_exclude=excl)
    restore_lm_head_gemm(tmp)
    make_d(out, src=tmp)   # 남은 FP32 가중치(민감한 층)를 가중치만 INT8 로
    tmp.unlink()


def make_e(out, lm_head_accuracy=4, block_accuracy=4):
    """E: 블록 단위 8비트 가중치(MatMulNBits, block 32, 대칭) + accuracy_level=4(블록 단위 INT8 계산).
    임베딩 표(wte)도 같은 8비트 블록 형식으로 한 번만 저장하고,
      - 토큰 임베딩: GatherBlockQuantized (필요한 행만 풀기)
      - 점수 계산(lm_head): MatMulNBits (같은 바이트를 [N, 블록 수, 32] 로 봄)
    가 공유한다. → 실행할 때마다 전체 가중치를 FP32 로 푸는 DequantizeLinear 가 사라진다(ADR-012).
    onnxruntime >= 1.23 필요."""
    from onnxruntime.quantization import matmul_nbits_quantizer as mq
    BLOCK = 32
    m = onnx.load(str(FP32))
    cfg = mq.DefaultWeightOnlyQuantConfig(block_size=BLOCK, is_symmetric=True, bits=8, accuracy_level=block_accuracy)
    qz = mq.MatMulNBitsQuantizer(m, algo_config=cfg, nodes_to_exclude=["lm_head_tied"])
    qz.process()
    m = qz.model.model
    g = m.graph
    inits = {i.name: i for i in g.initializer}

    # 같은 가중치를 두 번 양자화한 사본(0번 층 단계값 계산용 c_attn) 정리
    seen = {}
    for node in g.node:
        if node.op_type != "MatMulNBits":
            continue
        key = (numpy_helper.to_array(inits[node.input[1]]).tobytes().__hash__(), tuple(inits[node.input[1]].dims))
        if key in seen:
            a, b = seen[key]
            for i, nm in ((1, a), (2, b)):
                old = node.input[i]
                node.input[i] = nm
                if old != nm and not any(old in n.input for n in g.node):
                    g.initializer.remove(inits[old])
        else:
            seen[key] = (node.input[1], node.input[2])

    # wte → 8비트 블록 양자화 (uint8, 영점 128)
    wname = "model.transformer.wte.weight"
    w = numpy_helper.to_array(inits[wname])                      # [V, 768]
    V, K = w.shape
    nb = K // BLOCK
    blocks = w.reshape(V, nb, BLOCK)
    scale = (np.abs(blocks).max(axis=2) / 127.0).astype(np.float32)
    scale[scale == 0] = 1.0
    q = (np.clip(np.round(blocks / scale[:, :, None]), -127, 127) + 128).astype(np.uint8)   # [V, nb, 32]
    g.initializer.remove(inits[wname])
    g.initializer.extend([
        numpy_helper.from_array(q, "wte_q8"),                                  # MatMulNBits B
        numpy_helper.from_array(scale.reshape(-1), "wte_scales"),              # MatMulNBits scales [V*nb]
        numpy_helper.from_array(np.full((V, nb), 128, np.uint8), "wte_zp2d"),  # GatherBlockQuantized 영점
        numpy_helper.from_array(np.array([V, K], np.int64), "wte_shape2d"),
        numpy_helper.from_array(np.array([V, nb], np.int64), "wte_scale_shape2d"),
    ])
    new_nodes = [
        helper.make_node("Reshape", ["wte_q8", "wte_shape2d"], ["wte_q8_2d"], name="wte_q8_view"),
        helper.make_node("Reshape", ["wte_scales", "wte_scale_shape2d"], ["wte_scales_2d"], name="wte_scales_view"),
    ]
    for node in list(g.node):
        if wname not in node.input:
            continue
        idx = list(g.node).index(node)
        if node.op_type == "Gather":
            rep = helper.make_node("GatherBlockQuantized", ["wte_q8_2d", node.input[1], "wte_scales_2d", "wte_zp2d"],
                                   list(node.output), name=node.name + "_gbq", domain="com.microsoft",
                                   gather_axis=0, quantize_axis=1, block_size=BLOCK, bits=8)
        elif node.op_type == "Gemm":
            rep = helper.make_node("MatMulNBits", [node.input[0], "wte_q8", "wte_scales"], list(node.output),
                                   name="lm_head_q8", domain="com.microsoft",
                                   K=K, N=V, bits=8, block_size=BLOCK, accuracy_level=lm_head_accuracy)
        else:
            raise RuntimeError(f"예상하지 못한 wte 사용처: {node.op_type}")
        g.node.remove(node)
        g.node.insert(idx, rep)
    for n in reversed(new_nodes):
        g.node.insert(0, n)
    if not any(o.domain == "com.microsoft" for o in m.opset_import):
        m.opset_import.append(helper.make_opsetid("com.microsoft", 1))
    onnx.save(m, str(out))


def make_c(out):
    from onnxruntime.transformers.float16 import convert_float_to_float16
    m = onnx.load(str(FP32))
    m16 = convert_float_to_float16(m, keep_io_types=True, disable_shape_infer=False)
    onnx.save(m16, str(out))


CANDIDATES = {
    "A": ("kogpt2-explainer.int8.onnx", lambda o: make_a(False, o)),
    "A2": ("kogpt2-explainer.int8pc.onnx", lambda o: make_a(True, o)),
    "B": ("kogpt2-explainer.q4.onnx", make_b),
    "C": ("kogpt2-explainer.fp16.onnx", make_c),
    "D": ("kogpt2-explainer.w8.onnx", make_d),
    "E": ("kogpt2-explainer.q8.onnx", make_e),
    "F": ("kogpt2-explainer.mix.onnx", make_f),
    # E2: 점수 계산(lm_head)만 FP32 계산(accuracy_level=1) — 마지막 은닉값을 양자화하지 않음
    "E2": ("kogpt2-explainer.q8l.onnx", lambda o: make_e(o, lm_head_accuracy=1)),
    # E1: 전부 FP32 계산(accuracy_level=1) — 가중치만 8비트
    "E1": ("kogpt2-explainer.q8f.onnx", lambda o: make_e(o, lm_head_accuracy=1, block_accuracy=1)),
}

if __name__ == "__main__":
    import sys
    keys = sys.argv[1:] or list(CANDIDATES)
    prep()
    for k in keys:
        fn, f = CANDIDATES[k]
        out = BUILD / fn
        f(out)
        print(k, out.name, round(out.stat().st_size / 2**20, 1), "MB")
