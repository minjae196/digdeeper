# PRD v1 - Digging Assistant

- Date: 2026-02-10
- Status: Draft
- Product goal: 자동 추천 소비를 줄이고, 사용자 주도 음악 발견(디깅) 경험을 강화한다.

## 1. Problem

기존 스트리밍 추천은 편의성은 높지만 반복 노출, 맥락 불일치, 통제권 상실로 피로도를 만든다.

## 2. Goals

1. 세션당 신규 아티스트 발견 수 증가
2. 탐색 깊이(Hop) 증가
3. 차단/부정 피드백의 즉시 반영
4. 디깅 경로(Trail)의 저장/재개/공유

## 3. Non-goals

1. 단기 재생시간 극대화 중심 피드
2. 인기차트 중심 노출 최적화

## 4. MVP Scope

1. Intent 기반 세션 시작(Safe/Balanced/Deep)
2. Dig Feed + Why this 표시
3. Hard negative feedback(즉시 차단)
4. Deep Dig branch
5. Trail 저장/재개
6. Spotify export

## 5. Core Scoring

`dig_score = w1*relevance + w2*novelty + w3*serendipity + w4*diversity + w5*rarity - penalty`

모드별 기본 가중치:

- Safe: relevance 0.45, novelty 0.10, serendipity 0.10, diversity 0.20, rarity 0.15
- Balanced: relevance 0.30, novelty 0.20, serendipity 0.20, diversity 0.15, rarity 0.15
- Deep: relevance 0.20, novelty 0.25, serendipity 0.25, diversity 0.10, rarity 0.20

## 6. Functional Requirements

1. FR-001 세션 시작 시 탐색 의도(mode) 입력
2. FR-002 Seed(artist/track/genre/import playlist) 지원
3. FR-003 카드별 Why this 노출
4. FR-004 차단 즉시 반영(같은 세션 재노출 금지)
5. FR-005 분기 탐색(Deep dig)
6. FR-006 Trail 저장 및 재개
7. FR-007 반복 노출 제한(artist/tag quota)

## 7. Data & Events

필수 이벤트:

- session_started
- candidate_impressed
- candidate_played
- candidate_skipped
- candidate_blocked
- deep_dig_clicked
- trail_saved
- trail_resumed

핵심 테이블(권장):

- dig_sessions
- dig_impressions
- dig_interactions
- dig_trails
- user_blocks
- user_explore_prefs

## 8. Success Metrics

1. 신규 아티스트 발견 수 / 세션
2. 평균 hop 깊이
3. Deep dig 클릭률
4. Trail 저장률/재개율
5. 차단 곡 재노출률(guardrail)

## 9. Release Plan

1. Phase 1: 계측 + Hard negative + Anti-loop
2. Phase 2: Dig feed + Why this + Mode slider
3. Phase 3: Branch + Trail 저장/재개
4. Phase 4: Export + 실험

