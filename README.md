# Commit News

일본어 기술 뉴스 사이트입니다. Astro로 목록·본문을 요청 시 렌더링하며, 관리자 화면에만 React와 TanStack Query를 사용합니다. Gemini가 작성한 기사는 Supabase에 저장하고 다음 페이지 요청부터 공개합니다. 댓글은 UI와 API 모두 제공하지 않습니다.

## 로컬 실행

Node.js 24를 사용합니다.

~~~sh
npm ci --ignore-scripts
npm run dev
~~~

- 사이트: http://127.0.0.1:4321/
- 관리자: http://127.0.0.1:4321/admin/
- 검색: http://127.0.0.1:4321/search/

로컬 미리보기를 별도 포트에서 열려면 다음 명령을 실행합니다. 미리보기 주소는 http://127.0.0.1:4322/ 이며 같은 Astro 개발 서버를 사용합니다.

~~~sh
npm run preview
~~~

기본 상태는 미리보기입니다. 일본어 샘플 기사 14편이 포함되어 있고, 기사 저장과 관리자 초안은 각 브라우저에 보관합니다. 관리자 미리보기에서 저장해도 공개 기사 파일은 바뀌지 않습니다. 실제 수집·AI 생성·외부 게시를 실행한 상태가 아닙니다.

## Vercel 연결

Vercel에서 <code>ichbintaesu/c_n</code> 저장소를 Import합니다.

| 항목 | 값 |
| --- | --- |
| Framework Preset | Astro |
| Root Directory | ./ |
| Node.js | 24.x |
| Build Command | npm run build |
| Output Directory | 프레임워크 기본값, Vercel 어댑터가 관리 |

<code>vercel.json</code>에 프레임워크·빌드·일일 수집 예약과 응답 헤더를 설정했습니다. 기존 Vercel 프로젝트에 Output Directory를 수동으로 지정했다면 프레임워크 기본값으로 돌립니다. 사이트 주소는 <code>PUBLIC_SITE_URL</code>이 우선이며, 생략하면 Vercel의 기본 프로덕션 도메인을 사용합니다. 사용자 지정 도메인을 연결하면 <code>PUBLIC_SITE_URL</code>을 해당 HTTPS 주소로 설정합니다.

추가 환경 변수 없이 샘플 미리보기를 배포할 수 있습니다. 실제 기사 수집·관리자 연결은 아래 설정이 필요합니다.

## 구현

| 영역 | 구성 |
| --- | --- |
| 기사 사이트 | Astro, TypeScript strict, Tailwind CSS |
| 본문 | Markdown, Content Collections, HTML 정제 |
| 관리자 | React, TanStack Query, Markdown 편집·미리보기 |
| 운영 데이터 | Supabase PostgreSQL, 관리자 RLS |
| 관리자 인증 | Supabase 이메일 로그인 링크 |
| 수집·작성 | TypeScript, Cheerio, Gemini API |
| 배포 | Vercel, Astro 서버 어댑터 |

공개 목록에는 제목·개요·주제·날짜·읽기 시간만 제공합니다. 수집에 사용한 원문 URL은 관리자 권한이 필요한 별도 테이블에 보관합니다.

## Supabase 연결

새 Supabase 프로젝트에 <code>supabase/migrations/001_initial.sql</code>과 <code>supabase/migrations/002_ingestion_schedule.sql</code>을 순서대로 적용합니다. 첫 번째 마이그레이션을 적용한 프로젝트에는 두 번째만 추가합니다. 기사·실행 이력·수집 대기열과 중복 실행 방지용 테이블 및 RLS 정책을 생성합니다.

Supabase 관리 화면에서 관리자 사용자를 만든 뒤, 해당 사용자의 UUID를 <code>public.admins.user_id</code>에 등록합니다. 일반 사용자는 관리자 권한을 스스로 부여할 수 없습니다.

Auth의 Site URL과 Redirect URLs에 운영 도메인과 <code>/admin/</code> 경로를 설정합니다. 로컬에서 인증을 확인하려면 <code>http://127.0.0.1:4321/admin/</code>도 허용합니다. 관리자 로그인의 자동 가입은 꺼져 있습니다.

실행 환경에 다음 변수를 설정합니다. 비밀 값은 서비스의 보안 설정에서 직접 관리하며 저장소나 문서에 기록하지 않습니다.

| 변수 | 용도 |
| --- | --- |
| <code>PUBLIC_SUPABASE_URL</code> | 브라우저에서 접근할 프로젝트 URL |
| <code>PUBLIC_SUPABASE_ANON_KEY</code> | RLS가 적용되는 브라우저용 키 |
| <code>PUBLIC_SITE_URL</code> | 정식 HTTPS 사이트 주소, canonical·RSS·사이트맵 |
| <code>PUBLIC_CONTENT_MODE</code> | live로 설정해 Supabase 공개 기사를 조회하고 색인·RSS·사이트맵·예약 수집 활성화 |
| <code>SUPABASE_URL</code> | 수집·내보내기 작업의 프로젝트 URL |
| <code>SUPABASE_SERVICE_ROLE_KEY</code> | 서버 작업 전용 키, 브라우저에 포함하지 않음 |
| <code>GEMINI_API_KEY</code> | Google AI Studio에서 발급한 서버 기사 작성 작업 전용 키 |
| <code>GEMINI_MODEL</code> | 사용할 Gemini 모델 ID, 기본 gemini-4-hydrogen |
| <code>CRON_SECRET</code> | Vercel 예약 요청 인증에 사용할 충분히 긴 무작위 비밀 값, 서버 전용 |
| <code>AUTO_PUBLISH</code> | 수동 수집 시 true이면 즉시 공개, false이면 초안 저장, 기본 true |
| <code>MAX_ARTICLES_PER_RUN</code> | 수동 수집의 최대 처리 기사 수, 기본 5·최대 100, 예약 수집은 5로 고정 |

운영 모드에서 목록·상세·검색·RSS·사이트맵은 Supabase의 공개 기사를 조회합니다. 관리자 저장과 공개 상태 변경은 다음 페이지 요청에 반영됩니다. <code>GEMINI_API_KEY</code>, <code>SUPABASE_SERVICE_ROLE_KEY</code>, <code>CRON_SECRET</code>은 Vercel의 서버 환경 변수로 직접 관리합니다.

## 수집·작성

Vercel 프로덕션에서 하루 한 번 최근 원문 최대 5개를 Gemini로 작성하고 자동 공개합니다. Cron 표현식은 <code>0 0 * * *</code>이며 한국·일본 시간 오전 9시대에 실행합니다. Hobby에서는 실행 분 단위를 보장하지 않습니다. 예약 설정은 다음 배포부터 적용됩니다.

기사 작성은 Google 공식 <code>@google/genai</code> SDK를 사용하며 요청은 <code>generativelanguage.googleapis.com</code>으로 전송합니다. 제목·개요·카테고리·태그·Markdown 본문은 구조화된 JSON으로 받고 기존 검증을 거쳐 저장합니다.

Google AI Pro 구독자는 구독한 개인 Google 계정으로 [Google Developer Program 혜택](https://me.developers.google.com/benefits)을 활성화하고 월 $10의 Google Cloud 크레딧을 개인 Cloud 결제 계정에 적용할 수 있습니다. 해당 결제 계정에 연결한 프로젝트에서 [Google AI Studio API 키](https://aistudio.google.com/apikey)를 발급한 뒤 실행 환경의 <code>GEMINI_API_KEY</code>에 직접 등록합니다. 계정의 결제 방식에 따라 최초 선충전이 필요할 수 있으며 크레딧 초과 사용은 별도 과금됩니다. 자세한 조건은 [Google 공식 안내](https://developers.google.com/profile/help/faq#gemini-api-billing)를 확인합니다.

1. 마지막으로 수집한 시점 이후의 최신글 목록을 페이지 단위로 읽습니다.
2. Ask·Show, 원문이 없는 글, 중복 원문을 제외합니다.
3. 원문 본문을 직접 읽어 일본어 기사 초안을 작성합니다. 긱뉴스 본문은 생성 모델에 전달하지 않습니다.
4. 문단·소제목과 충분한 분량을 확인해 저장합니다. 공개 본문에 원문이나 수집 사이트 링크를 넣지 않습니다.
5. 검증된 기사를 Supabase에 공개 상태로 저장합니다.
6. 목록·본문과 RSS·사이트맵에서 새 기사를 바로 조회합니다.

예약 엔드포인트는 <code>/api/cron/ingest/</code>입니다. Vercel이 <code>CRON_SECRET</code>으로 인증한 요청만 처리합니다. DB 임대로 동시 실행을 막고 UTC 날짜별 예약 실행을 한 번으로 제한합니다. 수집·생성 작업의 시간 예산은 240초이며 실행 이력 저장과 임대 해제에는 별도 짧은 제한을 둡니다. 개별 원문 요청은 최대 20초, 개별 Gemini 요청은 최대 60초로 제한합니다. 시간 안에 처리하지 못한 원문은 대기열에 남습니다.

원문이나 AI 요청의 개별 실패는 이력에 남고 최대 세 번 시도합니다. 실패한 항목은 체크포인트와 별개로 큐에 남습니다. 원문이 차단되거나 본문을 확인할 수 없으면 우회하거나 수집 사이트의 요약문으로 대체하지 않습니다.

같은 원문은 안정적인 기사 ID를 사용하므로 중단 후 재시도해도 중복 생성하거나 관리자가 편집한 기존 본문을 덮어쓰지 않습니다.

최신글 20페이지 안에서 이전 체크포인트에 도달하지 못하면 체크포인트를 넘기지 않고 실패합니다. 장기간 중단된 경우에는 수집 가능한 이력과 누락 범위를 운영자가 확인해야 합니다.

~~~sh
npm run collect -- --dry-run
~~~

위 명령은 최근 24시간의 발견 건수만 확인합니다. 인증 정보·데이터베이스·AI 요청·기사 게시를 사용하지 않습니다.

~~~sh
npm run collect
npm run content:export
npm run build
~~~

<code>npm run collect</code>는 예약과 같은 파이프라인을 수동 실행합니다. <code>content:export</code>와 <code>build</code>는 선택적으로 기사 파일을 보관하거나 배포 산출물을 만들 때 사용합니다. 자동 공개에는 내보내기나 재배포가 필요하지 않습니다. 내보내기는 <code>src/content/articles/generated/</code>만 관리하며, 이전 생성 디렉터리는 <code>.data/content-backups/</code>로 옮겨 보존합니다. 직접 작성한 샘플 파일은 덮어쓰지 않습니다.

## 검색 노출과 공유

운영 빌드는 <code>PUBLIC_CONTENT_MODE=live</code>를 설정합니다. 사이트 주소는 <code>PUBLIC_SITE_URL</code> 또는 Vercel의 기본 프로덕션 도메인을 사용합니다. 운영 모드에서 공개 도메인이 없거나 로컬 주소·HTTP·하위 경로·쿼리를 지정하면 빌드를 중단합니다. 도메인 값은 오류에 출력하지 않습니다.

미리보기는 모든 HTML에 <code>noindex,follow</code>를 표시합니다. 검색·저장·관리자·404·빈 목록·샘플 기사는 운영 모드에서도 색인 대상에서 제외합니다. 크롤러가 noindex를 읽을 수 있도록 robots.txt에서 해당 경로를 차단하지 않습니다. 관리자 보호는 인증과 RLS가 담당합니다.

기사별 제목·설명·canonical·OG·Twitter 카드와 NewsArticle·BreadcrumbList 구조화 데이터를 요청 시 생성합니다. 목록에는 CollectionPage·ItemList, 사이트에는 WebSite·Organization 정보를 제공합니다. 작성자는 화면에 표시한 Commit News編集部와 소개 페이지를 연결합니다. 공유용 제목 카드를 기사 사진으로 표시하지 않습니다.

발행일과 수정일은 기사 데이터에서 가져옵니다. DB의 <code>updated_at</code>을 내보내기에 포함하며 재빌드 시각으로 수정일을 갱신하지 않습니다. 카테고리를 포함한 목록의 각 페이지는 고유한 제목·설명·자기 canonical과 일반 링크를 갖습니다. 본문 아래에는 관련 기사를 제공합니다.

사이트맵은 <code>/sitemap-index.xml</code>에서 시작하며 5,000개 URL 단위로 나눕니다. 실제 공개 기사와 내용이 있는 목록만 포함하고 수정일은 실제 기사 변경 시각을 사용합니다. RSS에도 실제 공개 기사만 넣습니다. 기본 샘플 미리보기에서는 사이트맵과 RSS에 기사를 싣지 않습니다.

기사별 1200×630 PNG 공유 이미지는 요청 시 서버에서 생성하며 사이트 기본 이미지와 아이콘은 빌드 때 생성합니다. 일본어 글꼴은 Google Fonts의 Noto Sans JP에서 FontTools 4.69.1로 만든 Regular(400)·SemiBold(600) 정적 인스턴스이며 <code>assets/fonts/OFL.txt</code>에 SIL Open Font License를 보관합니다. 글꼴과 렌더러는 공개 페이지에 다운로드하지 않습니다. 글꼴 원본은 https://github.com/google/fonts/tree/main/ofl/notosansjp 입니다.

정식 도메인 배포 후 Google Search Console에서 소유권을 확인하고 사이트맵을 제출합니다. 실제 URL의 색인 가능 여부와 리치 결과를 검사하고 Search Console의 Core Web Vitals를 확인합니다. 로컬 검증은 실제 검색 노출이나 순위를 보장하지 않습니다.

## 운영 메모

기사 목록 왼쪽의 커밋 그래프는 표시 순서를 따라 그리는 장식입니다. 분기는 실제 기사 간 관계를 나타내지 않습니다. 검색·저장·페이지 이동·화면 크기 변경에 맞춰 보이는 기사 제목의 첫 줄에 노드를 정렬합니다. 기사 제목은 기존 상세 페이지로 이동합니다.

브라우저에서 직접 서버 데이터를 조회·변경하는 관리자 작업은 TanStack Query로 관리합니다. 기사 읽기·검색·북마크에는 React를 로드하지 않습니다.

라이트·다크 모드는 첫 방문 시 시스템 설정을 따릅니다. 상단 오른쪽의 전환 버튼으로 선택한 모드는 브라우저에 저장되며 페이지 이동·새로고침·다른 탭에도 적용됩니다. JavaScript를 사용하지 않을 때는 시스템의 색상 설정을 따릅니다.

기사 목록은 최소 10개를 표시하고, 헤더·페이지 이동·푸터를 제외한 화면 높이에 맞춰 표시 개수를 늘립니다. 남은 기사가 10개보다 적으면 남은 기사만 표시합니다. 실제 행 높이로 계산하므로 화면 폭에 따른 제목 줄바꿈도 반영합니다. 다음·이전 목록은 실제 표시 범위를 기준으로 이어지고, 화면 크기를 바꿀 때는 현재 목록의 시작 위치와 키보드 포커스를 유지합니다.

기본 목록은 페이지당 10개로 유지합니다. 추가 기사는 TanStack Query Core를 통해 같은 사이트의 페이지에서 필요한 만큼만 읽으며 공개 목록에 React를 로드하지 않습니다. 화면에 표시한 목록에 맞춰 ItemList 구조화 데이터도 갱신합니다. 읽기 위치는 URL fragment로 전달하고 canonical·사이트맵에는 포함하지 않습니다. JavaScript가 없거나 추가 페이지를 읽지 못하면 기본 목록과 링크로 계속 읽을 수 있습니다.

첫 화면부터 테마를 적용하기 위해 <code>src/scripts/theme.ts</code>를 head에서 동기 실행합니다. 해당 파일은 브라우저에서 그대로 실행할 수 있는 JavaScript 문법으로 유지합니다. Layout은 실제 소스의 해시를 CSP에 등록하므로 초기화 코드를 변경하면 다시 빌드해야 합니다.

공개 테이블에는 공개 기사만 노출합니다. 수집 URL·실행 이력과 초안은 관리자 권한이 필요합니다. 댓글 테이블이나 댓글 작성 엔드포인트는 생성하지 않습니다.

외부 HTML은 실행하지 않고 텍스트만 추출합니다. 수집 요청은 HTTPS와 공개 IP만 허용하며, DNS 결과와 리디렉션도 확인합니다. 응답 크기와 요청 시간에 상한을 둡니다.

Astro가 페이지별 실행 스크립트와 스타일의 CSP 해시를 생성합니다. <code>vercel.json</code>은 프레임 삽입을 차단하는 응답 헤더를 추가합니다. Supabase에 사용자 지정 도메인을 사용하면 <code>astro.config.mjs</code>의 <code>connect-src</code>에 해당 도메인을 명시적으로 추가합니다.

AI의 독립적인 기사 작성이나 출처 비표시가 저작권 문제의 부재를 보장하지는 않습니다. 실제 운영 시 사용할 수 있는 원문과 재사용 조건을 확인해야 합니다.
