"""KoGPT2 → ONNX(FP32) 변환. 사용: python export_onnx.py"""
import shutil

import onnx
import torch

from common import (ALL_OUTPUT_NAMES, BUILD, HEAD_DIM, N_HEAD, OUTPUT_NAMES, PAST_NAMES, PRESENT_NAMES, SRC_MODEL, SPECIAL_TOKENS, ExplainerWrapper,
                    load_model, load_tokenizer, save_json)


def dedupe_lm_head(m):
    """상수 접기로 생긴 wte 전치 사본([768, V])을 없애고 Gemm(transB=1)로 wte 를 직접 쓴다."""
    from onnx import helper, numpy_helper
    import numpy as np
    inits = {i.name: i for i in m.graph.initializer}
    wte_name = next(n for n, i in inits.items() if list(i.dims) == [51200, 768])
    wte = numpy_helper.to_array(inits[wte_name])
    for idx, node in enumerate(m.graph.node):
        if node.op_type != "MatMul" or node.input[1] not in inits:
            continue
        t = inits[node.input[1]]
        if list(t.dims) != [768, 51200]:
            continue
        assert np.array_equal(numpy_helper.to_array(t), wte.T), "전치 사본이 wte 와 다름"
        gemm = helper.make_node("Gemm", [node.input[0], wte_name], list(node.output),
                                name="lm_head_tied", transB=1)
        m.graph.node.remove(node)
        m.graph.node.insert(idx, gemm)
        m.graph.initializer.remove(t)
        print("replaced", t.name, "with Gemm(transB=1) on", wte_name)
        return
    print("no duplicate found")


def patch_conv1d():
    """HF Conv1D(addmm)는 Gemm 으로 내보내져 동적 양자화 대상(MatMul)에서 빠진다.
    수학적으로 같은 x @ W + b 로 바꿔 MatMul + Add 로 내보낸다."""
    from transformers.pytorch_utils import Conv1D

    def forward(self, x):
        return torch.matmul(x, self.weight) + self.bias
    Conv1D.forward = forward


def main():
    patch_conv1d()
    BUILD.mkdir(parents=True, exist_ok=True)
    tok = load_tokenizer()
    model = load_model()
    wrapper = ExplainerWrapper(model).eval()

    # P(앞 토큰 수)와 T(새 토큰 수)가 모두 동적이 되도록 P=3, T=2 로 추적
    dummy = torch.tensor([tok.encode("달면 삼키고 쓰면")[:2]], dtype=torch.long)
    past = tuple(torch.randn(1, N_HEAD, 3, HEAD_DIM) for _ in PAST_NAMES)
    dyn = {"input_ids": {1: "T"}, "tok_emb": {1: "T"}, "hidden_last": {1: "T"}}
    for n in OUTPUT_NAMES:
        if n.startswith("attn_") or n.startswith("l0_"):
            dyn[n] = {2: "T", 3: "S"}
    for n in PAST_NAMES:
        dyn[n] = {2: "P"}
    for n in PRESENT_NAMES:
        dyn[n] = {2: "S"}

    out_path = BUILD / "kogpt2-explainer.fp32.onnx"
    with torch.no_grad():
        torch.onnx.export(wrapper, (dummy, *past), str(out_path), opset_version=17,
                          input_names=["input_ids", *PAST_NAMES], output_names=ALL_OUTPUT_NAMES,
                          dynamic_axes=dyn, do_constant_folding=True)

    m = onnx.load(str(out_path))
    dedupe_lm_head(m)
    onnx.save(m, str(out_path))
    onnx.checker.check_model(str(out_path))
    inits = sorted(((i.name, list(i.dims)) for i in m.graph.initializer),
                   key=lambda x: -torch.tensor(x[1]).prod().item())
    big = [(n, d) for n, d in inits if len(d) == 2 and 51200 in d]
    print("vocab-sized initializers:", big)
    assert len(big) == 1, "wte 가 ONNX 안에서 중복 저장됨"
    print("saved", out_path, round(out_path.stat().st_size / 2**20, 1), "MB")

    # transformers.js 용 tokenizer_config.json + tokenizer.json
    tdir = BUILD / "tokenizer"
    tdir.mkdir(exist_ok=True)
    shutil.copy(SRC_MODEL / "tokenizer.json", tdir / "tokenizer.json")
    save_json(tdir / "tokenizer_config.json", {
        "tokenizer_class": "PreTrainedTokenizerFast",
        **SPECIAL_TOKENS,
        "add_bos_token": False, "add_eos_token": False,
        "model_max_length": 1024, "clean_up_tokenization_spaces": False,
    }, indent=2)


if __name__ == "__main__":
    main()
