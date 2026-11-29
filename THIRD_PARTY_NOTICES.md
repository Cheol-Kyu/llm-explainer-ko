# 제3자 고지 (THIRD_PARTY_NOTICES)

## 모델
- **KoGPT2** (`skt/kogpt2-base-v2`) — SK텔레콤, CC BY-NC-SA 4.0. 변경 내용은 `LICENSE-MODEL.md` 참고.

## 참고·이식한 코드
- **transformer-explainer** — Polo Club of Data Science, MIT License. https://github.com/poloclub/transformer-explainer
  화면 형식과 구조 패턴(스토어 중심 상태 관리, Sankey 연결선, 교과서 패널 페이지 훅, 청크 캐시, 어텐션 행렬 단계 표시)을 참고해 새로 작성했다(`docs/decisions.md` ADR-001). 코드를 이식하는 경우 해당 파일 머리에 출처를 남긴다.

  ```
  MIT License

  Copyright (c) 2022 Polo Club of Data Science

  Permission is hereby granted, free of charge, to any person obtaining a copy
  of this software and associated documentation files (the "Software"), to deal
  in the Software without restriction, including without limitation the rights
  to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
  copies of the Software, and to permit persons to whom the Software is
  furnished to do so, subject to the following conditions:

  The above copyright notice and this permission notice shall be included in all
  copies or substantial portions of the Software.

  THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
  IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
  FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
  AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
  LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
  OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
  SOFTWARE.
  ```

## 런타임 라이브러리 (프런트 번들·자체 호스팅)
- onnxruntime-web 1.20.1 — Microsoft, MIT License (WASM 바이너리를 `/ort/` 에서 자체 제공)
- @huggingface/transformers 3.8.1 — Hugging Face, Apache-2.0 (토크나이저 기능만 사용, 원격 허브 접근 끔)
- @huggingface/jinja — Hugging Face, MIT (transformers.js 의존)
- Svelte / SvelteKit — MIT
- D3 — ISC
- GSAP — GreenSock Standard "No Charge" License
- KaTeX — MIT
- Tailwind CSS — MIT

## 백엔드 (Java)
- Spring Boot 3.5 / Spring Framework / Spring Data JPA / Spring Security Crypto — Apache-2.0
- Hibernate ORM — Apache-2.0 (6.x 이후)
- Flyway Community — Apache-2.0
- MySQL Connector/J — GPL-2.0 with Universal FOSS Exception
- springdoc-openapi, Swagger UI — Apache-2.0
- Bucket4j — Apache-2.0
- 테스트: JUnit 5 (EPL-2.0), Testcontainers (MIT), AssertJ (Apache-2.0)

## 빌드 타임 도구 (배포물에 포함되지 않음)
- PyTorch (BSD-3), Hugging Face transformers·tokenizers (Apache-2.0), ONNX (Apache-2.0), onnxruntime (MIT), NumPy (BSD-3), scikit-learn (BSD-3), matplotlib (PSF 기반)

## 규칙 기반 모드 말뭉치
- **한국어 위키백과** 일부(`kowiki-latest-pages-articles1.xml-p1p82407.bz2`, 2026-11-01 덤프, 앞쪽 문서 최대 60,000개) — 위키백과 기여자들, **CC BY-SA 4.0** (https://creativecommons.org/licenses/by-sa/4.0/deed.ko)
  - 변경 내용: 위키 문법 제거 → 문장 분리 → 어절 단위 bigram/trigram 빈도만 집계, 상위 후보만 남기고 금칙어 제거. 원문 문장은 배포하지 않는다.
  - 결과물 `artifacts/data/ngram.json` 은 같은 라이선스(CC BY-SA 4.0)로 배포한다.
- 교재 예문(고등학교 「정보」 Ⅳ단원 140~151쪽): 교육 목적 인용

## 빌드 타임 글꼴(배포물 미포함)
- 나눔고딕(koreanize-matplotlib 동봉) — SIL Open Font License 1.1 (보고서 그림용)
