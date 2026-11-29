"""model-tools 공통 설정. 빌드 타임 전용(운영 환경에 두지 않음)."""
from __future__ import annotations

import json
import math
from pathlib import Path

import torch
import torch.nn.functional as F

ROOT = Path(__file__).resolve().parent.parent
TOOLS = ROOT / "model-tools"
SRC_MODEL = TOOLS / ".cache" / "kogpt2-base-v2"
BUILD = TOOLS / ".cache" / "build"          # 중간 산출물(FP32 ONNX 등)
ARTIFACTS = ROOT / "artifacts"

MODEL_ID = "skt/kogpt2-base-v2"
MAX_TOKENS = 48
N_LAYER = 12
N_HEAD = 12

SPECIAL_TOKENS = dict(bos_token="</s>", eos_token="</s>", unk_token="<unk>",
                      pad_token="<pad>", mask_token="<mask>")

# 교재 예문 (PROMPT.md 4장 6번, 교재 원문 띄어쓰기 유지)
GOLDEN_PROMPTS = [
    "여름 벌레에게 얼음을 이야기 할 수 없다는 하충어빙",
    "여름 벌레에게는 얼음을 말해줄 수 없다는 하충어빙",
    "용호는 새 컴퓨터를 샀다. 집에 들어와 그것을",
    "용호는 도서관에서 소설책을 빌린 후, 열람실로 들어와 그것을",
    "달면 삼키고 쓰면",
    "나는 학교에",
    "고3 수험생",
    "인공지능융합교육의 교육목적과 교육의 방향, 추구하는 가치는 무엇일까?",
]

OUTPUT_NAMES = (["logits_last"] + [f"attn_{i}" for i in range(N_LAYER)]
                + ["tok_emb", "hidden_last", "l0_scores", "l0_masked"])
# 이어서 계산(KV 캐시, ADR-011): 앞 토큰들의 key/value 를 입력으로 받고 새 key/value 를 출력한다.
PAST_NAMES = [f"past_{kv}_{i}" for i in range(N_LAYER) for kv in ("key", "value")]
PRESENT_NAMES = [f"present_{kv}_{i}" for i in range(N_LAYER) for kv in ("key", "value")]
ALL_OUTPUT_NAMES = OUTPUT_NAMES + PRESENT_NAMES
HEAD_DIM = 64


def load_tokenizer():
    from transformers import PreTrainedTokenizerFast
    return PreTrainedTokenizerFast.from_pretrained(str(SRC_MODEL), **SPECIAL_TOKENS)


def load_model():
    from transformers import GPT2LMHeadModel
    m = GPT2LMHeadModel.from_pretrained(str(SRC_MODEL), attn_implementation="eager")
    m.eval()
    return m


class ExplainerWrapper(torch.nn.Module):
    """필요한 출력만 내보내는 래퍼.

    logits_last : [1, V]        마지막 위치 점수(lm_head = wte 공유, Gemm transB 로 중복 저장 방지)
    attn_i      : [1, H, T, T]  i번 층 어텐션(소프트맥스 후)
    tok_emb     : [1, T, 768]   위치 임베딩을 더하기 전 토큰 임베딩
    hidden_last : [1, T, 768]   마지막 층 출력(ln_f 후)
    l0_scores   : [1, H, T, T]  0번 층 QK^T/sqrt(d)
    l0_masked   : [1, H, T, T]  0번 층 마스킹 후 점수(뒤쪽 = -inf)
    """

    def __init__(self, model):
        super().__init__()
        self.model = model
        self.tr = model.transformer

    def forward(self, input_ids, *past):
        """past: past_key_0, past_value_0, ... [1, H, P, 64] (P=0 이면 처음부터 계산).
        출력의 어텐션·임베딩·은닉값은 새로 넣은 T개 토큰 위치에 대한 것이다(어텐션은 [1, H, T, P+T]).
        GPT 계열은 앞쪽 토큰만 보므로, 앞 위치의 값은 토큰을 덧붙여도 변하지 않는다 → 결과가 처음부터 계산한 것과 같다."""
        pkv = tuple((past[2 * i], past[2 * i + 1]) for i in range(N_LAYER)) if past else None
        out = self.tr(input_ids=input_ids, past_key_values=pkv, output_attentions=True,
                      output_hidden_states=True, use_cache=True, return_dict=True)
        hidden_last = out.last_hidden_state                       # ln_f 적용 후
        last = hidden_last[:, -1, :]                              # [1, 768]
        logits_last = F.linear(last, self.tr.wte.weight)          # Gemm(transB=1)
        tok_emb = self.tr.wte(input_ids)

        # 0번 층 단계값 (transformer-explainer model.py 방식을 HF 모듈 위에서 재계산)
        T = input_ids.shape[1]
        P = past[0].shape[2] if past else 0
        pos = torch.arange(P, P + T, device=input_ids.device).unsqueeze(0)
        h0 = tok_emb + self.tr.wpe(pos)
        blk = self.tr.h[0]
        x = blk.ln_1(h0)
        qkv = blk.attn.c_attn(x)
        q, k, _ = qkv.split(self.tr.config.n_embd, dim=2)
        hs = self.tr.config.n_embd // N_HEAD
        q = q.view(1, T, N_HEAD, hs).transpose(1, 2)
        k = k.view(1, T, N_HEAD, hs).transpose(1, 2)
        if past:
            k = torch.cat([past[0], k], dim=2)
        scores = (q @ k.transpose(-2, -1)) / math.sqrt(hs)
        causal = torch.ones(T, P + T, dtype=torch.bool, device=input_ids.device).tril(diagonal=P)
        masked = scores.masked_fill(~causal, float("-inf"))

        presents = []
        for kv in out.past_key_values:
            presents.extend([kv[0], kv[1]])
        return (logits_last, *out.attentions, tok_emb, hidden_last, scores, masked, *presents)


def save_json(path: Path, obj, indent=None):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(obj, ensure_ascii=False, indent=indent), encoding="utf-8")
