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
    from onnxruntime.quantization.matmul_4bits_quantizer import MatMul4BitsQuantizer
    m = onnx.load(str(FP32_WTEQ))
    qz = MatMul4BitsQuantizer(m, block_size=32, is_symmetric=True)
    qz.process()
    qz.model.save_model_to_file(str(out), use_external_data_format=False)
    check_wte_consumers(out)


def make_d(out):
    """가중치만 INT8(출력 채널별 대칭), 계산은 FP32 (W8A32). 활성값은 양자화하지 않는다."""
    m = onnx.load(str(FP32_WTEQ))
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
