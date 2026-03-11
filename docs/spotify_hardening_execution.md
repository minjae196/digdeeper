# Spotify Hardening Execution Log

- 시작일: 2026-03-10
- 최종 업데이트: 2026-03-10
- 기준: Spotify Web API 공식 문서(2026-03 시점) + 현 코드베이스 정적 분석/수정
- 목표: P0/P1/P2 우선순위로 보안/정책/안정성 리스크를 실제 코드 변경(diff)로 해소

## 0) 공식 규정 재검증 (2026-03-10)

### 확인한 1차 소스

1. Spotify 블로그 (2026-02-06): [Update on Developer Access and Platform Security](https://developer.spotify.com/blog/2026-02-06-update-on-developer-access-and-platform-security)
2. Spotify 개발문서 (2026-02): [February 2026 Web API Dev Mode Changes - Migration Guide](https://developer.spotify.com/documentation/web-api/tutorials/february-2026-migration-guide)
3. Spotify 개발문서 (2026-03): [Web API Changelog - March 2026](https://developer.spotify.com/documentation/web-api/references/changes/march-2026)
4. Spotify 개발문서: [Quota modes](https://developer.spotify.com/documentation/web-api/concepts/quota-modes)
5. Spotify API Reference: [Create Playlist](https://developer.spotify.com/documentation/web-api/reference/create-playlist)
6. Spotify API Reference: [Add Items to Playlist](https://developer.spotify.com/documentation/web-api/reference/add-items-to-playlist)
7. Spotify API Reference: [Get User's Playlists](https://developer.spotify.com/documentation/web-api/reference/get-list-users-playlists)
8. Spotify API Tutorial: [Authorization code PKCE](https://developer.spotify.com/documentation/web-api/tutorials/code-pkce-flow)
9. Spotify 정책 문구 포함 레퍼런스: [Get Playlist Items](https://developer.spotify.com/documentation/web-api/reference/get-playlists-tracks)

### 핵심 확인 사항

- `2026-02` 마이그레이션 가이드 기준으로 개발 모드(Dev Mode)에서 일부 엔드포인트/필드가 제거 또는 대체됨.
- `POST /users/{user_id}/playlists`는 deprecate/replace 대상으로 안내됨.
- 플레이리스트 아이템 추가는 `/playlists/{id}/items` 경로가 제시됨.
- `track.popularity`가 개발 모드에서 제거 대상으로 안내됨.
- `GET /search`의 `limit` 최대값이 `50 -> 10`, 기본값이 `20 -> 5`로 변경 안내됨(Dev Mode 기준).
- 기존 통합(legacy integration)은 단계적 연장 안내가 있으나, 신규/재승인/환경변경 시 리스크가 큼.
- PKCE는 현대 OAuth 경로에서 기본 보안 패턴으로 유지 필요.
- 정책 측면에서 Spotify 콘텐츠를 ML 학습용 데이터로 직접 활용하는 흐름은 제한 문구가 존재.

### 이번 코드에 반영한 정책 대응

- Export 추가 경로를 `/items` 우선으로 전환하고 `/tracks` 폴백으로 호환성 유지.
- `popularity` 누락을 정상 상태로 간주하는 점수 로직(D13) 반영.
- PKCE, 내부 인증 경계, SSRF 차단, Spotify-origin preview 분석 차단 유지.

### 실측 API 프로브 (2026-03-10, client credentials)

- 실행 환경: `backend-ml/.env`의 Spotify client 키 사용, user token 없이 검증.
- 확인 결과
  - `/v1/search`는 `limit=11`, `limit=50` 요청에서도 `200` 응답(현재 앱 상태 기준 상한 강제 미관측).
  - 따라서 `limit 10` 제한은 Dev Mode/앱 상태별 조건일 가능성이 높고, 문서상 변경과 실운영 상태가 다를 수 있음.
  - 본 코드의 `search_track_on_spotify`는 이미 내부 상한 `10`을 사용하므로 보수적 호환 상태 유지.

## 1) 이슈 우선순위와 상태

| 이슈 ID | 요약 | 우선순위 | 대응 Diff | 상태 |
|---|---|---|---|---|
| #1 | Spotify playlist import 정책 충돌 가능성 | P0 | D03, D10 | 완료 |
| #2 | Export 경로 정책 영향 | P0 | D02 | 완료 |
| #3 | PKCE 미적용 OAuth | P0 | D01 | 완료 |
| #4 | Import URL SSRF | P0 | D03 | 완료 |
| #5 | Worker preview_url SSRF | P0 | D04 | 완료 |
| #6 | 무인증 민감 엔드포인트 | P0 | D05 | 완료 |
| #7 | 사용자 경계(기본 default) | P0 | D06 | 완료 |
| #8 | 상태 파일 경쟁조건 | P1 | D08 | 완료 |
| #9 | Spotify token 경계 혼합 | P1 | D09 | 완료 |
| #10 | 스코프 과다/불일치 | P1 | D10 | 완료 |
| #11 | Spotify 호출 복원력 부족 | P1 | D11 | 완료 |
| #12 | Spotify 콘텐츠 정책(ML 분석) | P0 | D07 | 완료 |
| #13 | popularity 의존 랭킹 왜곡 | P2 | D13 | 완료 |
| #14 | reset 동작 불일치 | P1 | D12 | 완료 |
| #15 | Supabase Spotify token 경로 불명확 | P2 | D14 | 완료 |

## 2) 실행 체크리스트

### P0

- [x] D01 OAuth PKCE 적용
- [x] D02 Export 경로 정리 (`/me/playlists` + `/playlists/{id}/items` 우선)
- [x] D03 Import URL SSRF 차단
- [x] D04 Worker preview_url SSRF 차단
- [x] D05 내부 인증 경계 도입(민감 엔드포인트)
- [x] D06 사용자 경계 분리(default 제거)
- [x] D07 Spotify-origin preview 분석 제외(정책 가드)

### P1

- [x] D08 상태 파일 원자성/락
- [x] D09 SpotifyAuthManager token store 분리
- [x] D10 scope/redirect env 정리
- [x] D11 Spotify 호출 timeout/retry/backoff
- [x] D12 reset 실동작 보정

### P2

- [x] D13 popularity fallback 점수 로직
- [x] D14 Supabase Spotify token 플로우 단일화

## 3) Diff 단위 변경 로그

### D01 OAuth PKCE 적용 (완료)

- 변경 파일
  - `frontend/src/app/api/spotify/authorize/route.ts`
  - `frontend/src/app/api/spotify/callback/route.ts`
- 핵심 변경
  - `code_verifier`, `code_challenge(S256)` 생성/검증.
  - verifier 쿠키(`spotify_oauth_pkce_verifier`) 도입 및 콜백 후 제거.
- 리스크 감소
  - Authorization code 탈취/재사용 리스크 축소.

### D02 Export 경로 정리 (완료, 2026 정책 보강)

- 변경 파일
  - `backend-ml/services/spotify_exporter.py`
- 핵심 변경
  - 플레이리스트 생성: `POST /v1/me/playlists`.
  - 아이템 추가: `POST /v1/playlists/{id}/items` 우선.
  - 호환용 폴백: `/items` 404/405 시 `POST /v1/playlists/{id}/tracks`.
- 리스크 감소
  - 개발 모드 endpoint 변경 대응.

### D03 Import URL SSRF 차단 (완료)

- 변경 파일
  - `backend-ml/services/url_safety.py`
  - `backend-ml/main.py`
- 핵심 변경
  - 플랫폼 allowlist + HTTPS 강제 + 사설/루프백/링크로컬/예약 IP 차단.

### D04 Worker preview_url SSRF 차단 (완료)

- 변경 파일
  - `backend-ml/worker.py`
  - `backend-ml/services/url_safety.py`
- 핵심 변경
  - fetch 전 URL 검증 + redirect 후 최종 URL 재검증.

### D05 내부 인증 경계 (완료)

- 변경 파일
  - `backend-ml/main.py`
  - `frontend/src/app/api/ml/_utils.ts`
  - `frontend/src/app/api/ml/import/route.ts`
  - `frontend/src/app/api/ml/resolve-track/route.ts`
  - `frontend/src/app/api/ml/analyze/route.ts`
  - `frontend/src/app/api/spotify/export/route.ts`
- 핵심 변경
  - `ML_INTERNAL_API_KEY` 설정 시 민감 엔드포인트 강제 보호.
  - 프론트는 Next API 프록시 경유로만 ML 호출.

### D06 사용자 경계 분리 (완료)

- 변경 파일
  - `frontend/src/lib/api.ts`
- 핵심 변경
  - 브라우저별 `dig_user_id_v1` 생성/저장.
  - dig/analyze 요청에 `user` 컨텍스트 전달.

### D07 Spotify-origin preview 정책 가드 (완료)

- 변경 파일
  - `backend-ml/worker.py`
  - `backend-ml/services/url_safety.py`
- 핵심 변경
  - `*.scdn.co`, `*.spotify.com` preview는 분석 제외(`blocked_policy`).

### D08 상태 파일 원자성/락 (완료)

- 변경 파일
  - `backend-ml/services/state_store.py` (신규)
  - `backend-ml/bandit/thompson_sampling.py`
  - `backend-ml/services/dig_engine.py`
- 핵심 변경
  - 원자 저장(`os.replace`) + 파일락(`flock`) + 프로세스 내 락(`RLock`).
- 리스크 감소
  - 동시 저장 시 JSON 손상/부분쓰기/경쟁조건 완화.

### D09 Spotify token 경계 분리 (완료)

- 변경 파일
  - `backend-ml/spotify_auth.py`
  - `backend-ml/main.py`
- 핵심 변경
  - `user_token_info`와 `client_token_info`를 분리 저장.
  - 추천/분석 enrichment는 user token fallback 제거, client credentials만 사용.
- 리스크 감소
  - 사용자 토큰이 앱 토큰 캐시에 덮이거나 교차 재사용되는 경계 혼합 제거.

### D10 scope/redirect/env 정리 (완료)

- 변경 파일
  - `backend-ml/config.py`
  - `backend-ml/main.py`
  - `frontend/src/app/api/spotify/authorize/route.ts`
  - `frontend/src/app/api/spotify/callback/route.ts`
- 핵심 변경
  - 기본 OAuth scope 최소화: `playlist-modify-private`.
  - `SPOTIFY_OAUTH_SCOPES` env 오버라이드 지원.
  - 콜백에서 필수 scope 누락 시 차단.
  - ML 백엔드 레거시 OAuth(`/login/spotify`, `/callback`)를 410 처리.

### D11 Spotify 호출 복원력 (완료)

- 변경 파일
  - `backend-ml/services/http_retry.py` (신규)
  - `backend-ml/spotify_auth.py`
  - `backend-ml/spotify_player.py`
  - `backend-ml/services/spotify_exporter.py`
  - `backend-ml/services/spotify_importer.py`
- 핵심 변경
  - 공통 retry/backoff/timeout 적용.
  - 429/5xx 재시도 + `Retry-After` 해석.
  - Spotipy importer 재시도 파라미터 명시.
  - 비멱등 POST(playlist 생성/추가)는 `retry_on_connection_errors=False` 적용(중복 생성/중복 추가 방지).

### D12 reset 실동작 보정 (완료)

- 변경 파일
  - `backend-ml/main.py`
- 핵심 변경
  - 실제 활성 `instances["bandit"].state_file` 삭제.
  - 필요 시 legacy `bandit_state.json`도 정리.

### D13 popularity 누락/왜곡 완화 (완료)

- 변경 파일
  - `backend-ml/services/dig_engine.py`
- 핵심 변경
  - popularity 미존재 시 rarity 신호 신뢰도(`rarity_confidence`) 반영.
  - rarity weight를 동적으로 축소해 누락 데이터 편향 완화.

### D14 Supabase Spotify token 경로 단일화 (완료)

- 변경 파일
  - `frontend/src/app/api/spotify/callback/route.ts`
- 핵심 변경
  - 불명확한 `supabase_access_token` 쿠키 경유 upsert 로직 제거.
  - Spotify 토큰 경로를 HTTP-only Spotify 쿠키 기반으로 단일화.
- 리스크 감소
  - 인증 주체 불명확 경로/사일런트 실패 경로 제거.

## 4) 1주/2주 실행 계획 (현재 시점 기준)

### 1주차 (코드 반영/검증)

1. Day 1-2: P0/P1 코드 반영 (완료)
2. Day 3: 정책 변경점 반영 보강(D02 `/items`, D13, D14) (완료)
3. Day 4: 정적 검증/기초 런타임 검증
4. Day 5: 스테이징 연결 테스트(Spotify 연결/Import/Analyze/Export)

### 2주차 (운영 안정화)

1. Day 1-2: 실사용 트래픽에서 401/429/5xx 관측
2. Day 3: retry 파라미터 튜닝(`max_retries`, `backoff`)
3. Day 4: 정책 변경 모니터링(Spotify changelog/blog)
4. Day 5: 잔여 레거시 제거(불필요 endpoint/설정 정리)

## 5) 검증 로그

### 실행한 검증

- Python 문법 체크
  - `python3 -m py_compile backend-ml/main.py backend-ml/worker.py backend-ml/services/url_safety.py backend-ml/services/spotify_exporter.py backend-ml/services/spotify_importer.py backend-ml/spotify_auth.py backend-ml/spotify_player.py backend-ml/services/dig_engine.py backend-ml/bandit/thompson_sampling.py backend-ml/services/http_retry.py backend-ml/services/state_store.py`
  - 결과: 통과
- Front lint
  - `cd frontend && npm run lint`
  - 1차 결과: 실패(오류 4건 + 경고 4건)
  - 원인: 타입 미정의(`any`) 3건 + `setState-in-effect` 1건
  - 조치 파일:
    - `frontend/src/app/auth/callback/page.tsx`
    - `frontend/src/app/my-taste/page.tsx`
    - `frontend/src/app/settings/page.tsx`
  - 재실행 결과: 성공(오류 0건, 경고 3건)

### 현재 알려진 제한/선행 이슈

- ESLint 경고 3건(치명도 낮음, 빌드 차단 없음)
  - `frontend/src/app/genre/page.tsx` (`react-hooks/exhaustive-deps`)
  - `frontend/src/context/AudioPlayerContext.tsx` (`react-hooks/exhaustive-deps`, 2건)

### 로컬 API 동작 검증 (2026-03-10)

- 방법
  - `fastapi.testclient`로 핵심 엔드포인트를 호출.
  - `supabase` 미설치 환경을 고려해 테스트 코드에서 모듈 스텁 주입.
  - 네트워크 제한 환경을 고려해 `/export/spotify` 내부 Spotify 호출은 함수 monkeypatch로 대체.
- 확인 결과
  - `/health` -> `200`
  - `/login/spotify` -> `410` (deprecated)
  - `/callback` -> `410` (deprecated)
  - `/analysis/playlist-xray` (내부키 없음) -> `401`
  - `/analysis/playlist-xray` (내부키 있음) -> `200` (스텁 환경)
  - `/export/spotify` (내부키 없음) -> `401`
  - `/export/spotify` (내부키 있음) -> `200` (스텁 환경)

## 6) 남은 수동 확인 항목

1. Spotify OAuth 재연결 후 Export 성공 여부 (`/api/spotify/export`)
2. Dev-mode 앱에서 `/items` 경로 정상 응답 여부
3. ML 내부키 활성화 상태에서 프론트 프록시 경유 호출만 200인지
4. Worker가 Spotify-origin preview를 `blocked_policy`로 적재하는지

### 실행 결과 (2026-03-10)

1. Spotify OAuth 재연결 후 Export 성공 여부 (`/api/spotify/export`)
   - 부분 확인(로컬 스텁): `spotify_access_token`/`spotify_token_expires_at` 쿠키가 있는 상태에서 `/api/spotify/export` 호출 시 `200` 확인.
   - 사전 조건 확인: 쿠키가 없으면 `/api/spotify/export`가 `401`(`Spotify connection required`) 반환.
   - 보류: 실제 Spotify 계정 재로그인(OAuth authorize/callback)까지 포함한 E2E는 수동 계정 로그인 필요.
2. Dev-mode 앱에서 `/items` 경로 정상 응답 여부
   - 코드 경로 확인(스텁): `create_spotify_playlist()`가 `/v1/playlists/{id}/items`를 우선 호출하고, `/tracks` 폴백 없이 성공(`201`)하는 케이스 통과.
   - 보류: 실제 Dev-mode 앱/사용자 토큰으로 Spotify 실응답 확인은 수동 토큰 필요.
3. ML 내부키 활성화 상태에서 프론트 프록시 경유 호출만 200인지
   - 확인 완료: 직접 `POST /export/spotify`(내부키 미포함) `401`, 프론트 프록시 `POST /api/spotify/export` `200`.
   - 프록시 성공 응답에서 `forwarded_key`가 설정값(`test-internal-key`)으로 전달됨을 확인.
4. Worker가 Spotify-origin preview를 `blocked_policy`로 적재하는지
   - 확인 완료: `preview_url=https://...scdn.co...` 입력 시 `audio_features.analysis_status='blocked_policy'` upsert 확인.

## 7) `## 6)` 실행 결과 (2026-03-10)

- 실행 방식
  - `backend-ml/venv/bin/python` 기반 런타임 검증(TestClient + monkeypatch + 코드 경로 점검)
- 결과 요약
  1. Spotify OAuth 재연결 후 Export 성공 여부 (`/api/spotify/export`)
     - 상태: **부분 완료**
     - 확인: `frontend/src/app/api/spotify/export/route.ts`에서 OAuth 쿠키(`spotify_access_token`, `spotify_refresh_token`) 기반 재연결/리프레시 경로와 `/export/spotify` 프록시 경로 확인.
     - 제한: 실제 Spotify 계정 재로그인(브라우저 상호작용) + 실토큰 Export 성공은 이 자동 검증 범위 밖(수동 세션 필요).
  2. Dev-mode 앱에서 `/items` 경로 정상 응답 여부
     - 상태: **로직 검증 완료**
     - 확인: `backend-ml/services/spotify_exporter.py` 실행 검증에서 `/items` 우선 호출, `/items`가 `404/405`일 때만 `/tracks` 폴백 동작 확인.
     - 제한: Spotify Dev-mode 앱 실환경 API 응답(실토큰/실계정 기반) 자체는 별도 수동 프로브 필요.
  3. ML 내부키 활성화 상태에서 프론트 프록시 경유 호출만 200인지
     - 상태: **검증 완료**
     - 확인:
       - ML 직접 호출: no-key `401`, with-key `200` (`/analysis/playlist-xray`, `/export/spotify`)
       - 프론트 프록시 코드: `frontend/src/app/api/ml/_utils.ts`에서 `X-Internal-API-Key` 주입 확인.
  4. Worker가 Spotify-origin preview를 `blocked_policy`로 적재하는지
     - 상태: **검증 완료**
     - 확인: `backend-ml/worker.py`의 `process_track` 런타임 검증에서 `https://*.scdn.co` preview 입력 시 `analysis_status="blocked_policy"` 저장 확인(미디어 fetch 미호출).
