# 모델 라이선스 고지 (LICENSE-MODEL)

이 앱이 배포하는 언어 모델 파일(`kogpt2-explainer.*.onnx.part*`)은 아래 원저작물의 **2차적 저작물**입니다.

- 원저작물: **KoGPT2** (`skt/kogpt2-base-v2`), SK텔레콤 — https://github.com/SKT-AI/KoGPT2
- 라이선스: **CC BY-NC-SA 4.0** (저작자표시-비영리-동일조건변경허락 4.0 국제) — https://creativecommons.org/licenses/by-nc-sa/4.0/deed.ko
- 이 2차적 저작물도 **같은 라이선스(CC BY-NC-SA 4.0)** 로 배포합니다. **상업적으로 사용할 수 없습니다.**

## 변경 내용
1. PyTorch → ONNX(opset 17) 변환.
2. **출력 추가·변경**: 교육용 시각화를 위해 마지막 위치 점수(`logits_last`), 12개 층 어텐션(`attn_0`~`attn_11`), 토큰 임베딩(`tok_emb`), 마지막 층 출력(`hidden_last`), 0번 층 어텐션 점수·마스킹 단계값(`l0_scores`, `l0_masked`)을 출력하도록 감쌌습니다. 가중치 값 자체는 학습으로 바꾸지 않았습니다.
3. **양자화**: 가중치를 INT8로 양자화했습니다(정확한 방식은 같은 폴더의 `manifest.json`의 `quantization` 항목). 이 때문에 원본 모델과 계산값이 약간 다를 수 있습니다.
4. 브라우저 전송을 위해 10MB 단위로 파일을 나눴습니다.

변환·양자화 도구: 이 저장소의 `model-tools/` (빌드 타임 전용).
