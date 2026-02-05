# AGENTS.md

이 레포는 3개 서비스(프론트/스프링/파이썬 ML)로 구성됩니다.
에이전트가 작업할 때 기본 플레이북으로 사용하세요.

## 레포 구조
- `frontend/`: Next.js 앱 (TypeScript, Tailwind, ESLint)
- `backend-spring/`: Spring Boot 서비스 (Java 17, Gradle)
- `backend-ml/`: FastAPI 서비스 (Python)
- `run_servers.sh`: 로컬 3개 서비스 동시 실행 스크립트

## 빠른 실행 (로컬)
- 레포 루트에서: `./run_servers.sh` (ML: 8000, Spring: 8080, Next: 3000)
- 수동 실행 방법은 `README_FIRST.md` 참고

## 빌드 / 린트 / 테스트 명령어
### 프론트엔드 (Next.js)
- 설치: `npm install`
- 개발 서버: `npm run dev`
- 빌드: `npm run build`
- 프로덕션 시작: `npm run start`
- 린트: `npm run lint`
- 테스트: 설정 없음 (테스트 러너 미확인)

### 백엔드 Spring (Java)
- 빌드: `./gradlew build`
- 실행(개발): `./gradlew bootRun`
- 전체 테스트: `./gradlew test`
- 단일 테스트 클래스: `./gradlew test --tests "com.minjae.project.SomeTest"`
- 단일 테스트 메서드: `./gradlew test --tests "com.minjae.project.SomeTest.someTestMethod"`

### 백엔드 ML (Python)
- 가상환경/의존성: `python3 -m venv venv && source venv/bin/activate && pip install -r requirements.txt`
- 개발 서버: `uvicorn main:app --reload --port 8000`
- 테스트: 설정 없음 (pytest/unittest 미확인)

## 환경 설정
- Python 필수 env: `LASTFM_API_KEY`, `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET`
- 선택 env: `SPOTIPY_REDIRECT_URI` (기본값: `backend-ml/config.py`)
- Spring 로컬은 H2 사용, 운영은 PostgreSQL 전제

## 코드 스타일 가이드
### 공통
- 작은 변경 위주로 작업하고 대규모 리팩터링은 피하세요.
- 기능상 필요하지 않다면 한 서비스 안에서만 변경하세요.
- 관련 없는 파일 포맷팅은 하지 마세요.

### TypeScript / React (frontend)
- `frontend/tsconfig.json`의 strict 모드 준수.
- 함수형 컴포넌트 + 기본 export 사용(현재 `app/` 패턴).
- import 순서: 외부 라이브러리 → 내부 별칭(`@/`) → 상대경로.
- 타입만 쓰는 경우 `import type`을 우선.
- Tailwind 클래스는 레이아웃 → 간격 → 색상 → 상태 순으로 정리.
- ESLint는 `eslint.config.mjs` 기준, 규칙 우회 금지.

### CSS / Tailwind
- 전역 스타일은 `src/app/globals.css`에만 추가.
- `@theme inline` 내부 변수 네이밍 유지.
- 불필요한 전역 선택자 추가 금지.

### Python (backend-ml)
- 함수/변수는 snake_case.
- 공개 함수와 API 모델에 타입 힌트 권장.
- FastAPI 라우트는 얇게, 로직은 서비스 모듈로 분리.
- 에러는 `HTTPException`으로 명확한 `detail` 제공.
- 무조건적 `except Exception`은 로깅/재발생 목적일 때만.
- 문자열은 기존 스타일(주로 큰따옴표) 유지.

### Java (backend-spring)
- 표준 Spring 애노테이션 사용 (`@RestController`, `@Service` 등).
- Lombok 사용 중 (`@Getter`, `@Setter`, `@RequiredArgsConstructor`).
- import 그룹: 프로젝트 → lombok → spring → java.*
- 제네릭 타입 명시 (`List<...>`, `Map<...>`).
- API 입출력은 `com.minjae.project.dto.Dto` 사용.

## 에러 처리
- Python: 라우트에서 `HTTPException(status_code, detail)` 사용.
- Java: 의미 있는 status/메시지 반환, 공통 처리 필요 시 `@ExceptionHandler`.
- Frontend: 에러는 UI에 표시하고 개발 중 콘솔 로깅.

## 데이터/영속성
- Spring H2는 로컬에서만, 재시작 시 데이터 초기화.
- ML은 `bandit_state.json` 사용 가능, 변경 시 주의.

## 단일 테스트 실행
- 기본적으로 Spring만 테스트 도구 구성됨(Gradle + JUnit).
- 프론트/ML에 테스트 추가 시 스크립트도 함께 추가.

## 린트/포매팅
- 프론트는 `npm run lint`로 ESLint 수행.
- Prettier/Black 설정 없음 → 불필요한 포맷 변경 금지.

## 네이밍 규칙
- 디렉터리: 기존 구조 유지 (`backend-ml`, `backend-spring`, `frontend`).
- 클래스(Java): PascalCase.
- 함수/변수: TS는 camelCase, Python은 snake_case.
- 상수(Python): SCREAMING_SNAKE_CASE 필요 시만.

## import 및 모듈
- 프론트 경로 별칭: `@/*` → `frontend/src/*`.
- Python은 `backend-ml` 루트 기준 평면 import 사용.
- `backend-ml` 내 순환 import 주의.

## 배포 관련
- `DEPLOYMENT.md`에 Railway 설정/환경변수 안내.
- 문서에 Maven 명령이 있으나 로컬은 Gradle wrapper 사용.

## Cursor / Copilot 규칙
- `.cursor/rules/`, `.cursorrules`, `.github/copilot-instructions.md` 없음.

## 안전 수칙
- 시크릿/`.env` 커밋 금지.
- `node_modules/` 및 빌드 산출물 수정 금지.

## 자주 발생하는 문제
- 통합 테스트는 3개 서비스 모두 실행 필요.
- 기본 포트: ML 8000, Spring 8080, Front 3000.
- ML은 Spotify/Last.fm 자격 증명 없으면 실패.

## 새 명령어 추가 시
- 정확한 명령과 디렉터리를 이 문서에 업데이트.
- `gradle` 대신 `./gradlew` 우선.

## 주요 엔트리 포인트
- ML API: `backend-ml/main.py`
- Spring: `backend-spring/src/main/java/com/minjae/project/BackendApplication.java`
- Front: `frontend/src/app/page.tsx`

## 테스트 전략(현재)
- Spring JUnit 기준(테스트 추가 시 적용).
- 프론트/ML은 기본 테스트 구성 없음.

## 포맷 예시 (불필요한 리포맷 금지)
- TS: 큰따옴표 + 세미콜론 사용.
- Python: 4스페이스 들여쓰기.
- Java: 4스페이스 들여쓰기, 애노테이션 별도 줄.

## 트러블슈팅
- ML 문제: `backend-ml/config.py` 환경변수 확인.
- Spring 문제: Gradle 로그 또는 `spring-server.log` 확인.
- Front 문제: `frontend/`에서 `npm install` 재실행.

## 에이전트 작업 원칙
- 변경은 최소/가역적으로.
- 가능하면 서비스 단위로 변경.
- 신규 env/script가 생기면 PR 설명에 명시.

## 마무리
- 도구/규칙이 바뀌면 이 문서를 업데이트.
- 마지막 업데이트: 에이전트 가이드 생성.
