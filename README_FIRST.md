# 🚀 프로젝트 실행 가이드

자동 실행 명령어가 보안 문제로 막혀서, 수동으로 실행하는 방법을 안내해드립니다.
아래 단계대로 따라하시면 됩니다!

## 1. 필수 프로그램 확인
이 프로젝트는 **Java (Spring), Python (AI), Node.js (Frontend)** 3가지를 모두 사용합니다.
터미널에서 다음 명령어로 설치 여부를 확인해주세요.

```bash
java -version   # Java 17 이상 필요
node -v         # v18 이상 필요
python3 --version 
gradle -v       # Gradle 필요 (brew install gradle)
```

## 2. 간편 실행 (스크립트 사용)
`developer_minjae` 폴더 안에서 다음 명령어를 실행하면 한 번에 켜집니다.

```bash
cd developer_minjae
chmod +x run_servers.sh
./run_servers.sh
```

## 3. (안 될 경우) 수동 실행 방법
위 스크립트가 안 되면, **터미널 3개**를 열고 각각 다음을 실행해주세요.

### 터미널 1: Python AI 서버
```bash
cd developer_minjae/backend-ml
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

### 터미널 2: Spring Boot 서버
```bash
cd developer_minjae/backend-spring
gradle bootRun
```

### 터미널 3: Frontend (웹 화면)
```bash
cd developer_minjae/frontend
npm install
npm run dev
```

다 켜지면 브라우저에서 **[http://localhost:3000](http://localhost:3000)** 으로 접속하세요!
