# 배포와 HTTPS

## 왜 HTTPS 가 필요한가
- 브라우저는 **보안 컨텍스트**(HTTPS 또는 `localhost`)에서만 Cache API 를 허용한다. HTTP 로 접속하면 모델(약 124MB)을 저장할 수 없어 **매번 다시 받거나**, 앱이 사전 계산 모드로만 동작한다.
- 멀티스레드 WASM 은 `crossOriginIsolated` 가 필요하다. 앱 서버와 아래 Nginx 설정이 COOP/COEP 헤더를 보낸다.

## 방법 1: Nginx 앞단에서 HTTPS 종료(권장)
1. 학교 도메인 인증서(또는 교육청·학교 내부 CA 인증서)를 `deploy/certs/fullchain.pem`, `deploy/certs/privkey.pem` 에 둔다.
2. `docker-compose.yml` 의 `nginx` 서비스 주석을 풀고, `app` 의 `ports` 를 `"127.0.0.1:8080:8080"` 으로 바꾼다.
3. `docker compose up -d` → `https://<서버 주소>/` 로 접속한다.
- Nginx 가 모델 청크·데이터를 직접 제공하므로 Java 서버 부담이 줄어든다(학급 30명 동시 다운로드 대비).
- 내부 CA 를 쓰면 학생 PC(크롬북)에 그 CA 가 신뢰 목록으로 배포되어 있어야 한다(교육청 관리 정책 확인).

## 방법 2: Spring Boot 가 직접 HTTPS
`application.yml` 또는 환경 변수로 `server.ssl.*` 를 설정한다(예: PKCS12 키스토어).
```
SERVER_SSL_ENABLED=true
SERVER_SSL_KEY_STORE=/app/certs/keystore.p12
SERVER_SSL_KEY_STORE_PASSWORD=...
SERVER_SSL_KEY_STORE_TYPE=PKCS12
SERVER_PORT=8443
```

## 확인
- `/diagnostics` 화면의 '보안 연결: 예', '교차 출처 격리(멀티스레드): 예' 표시
- 모델을 한 번 받은 뒤 새로고침해도 다시 받지 않는다(진단 화면 '저장된 모델 사용')

## 수업 전 체크리스트
- 교사 PC 와 학생 PC 마다 `/diagnostics` 를 한 번 열어 모델을 미리 받아 둔다(Phase 7 에서 교사용 '모델 미리 받기' 화면 제공).
- 서버 비밀값(.env): `DB_PASSWORD`, `MYSQL_ROOT_PASSWORD`, `APP_TOKEN_SECRET`(교사 로그인 토큰 서명 키, 비우면 재시작 때마다 교사 재로그인)
