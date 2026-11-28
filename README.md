# 대화위키

카카오톡 대화를 API로 업로드하고, URL의 위키·문서 ID로 API 데이터를 조회하는 React 서비스입니다.


## 실행

```sh
npm install
npm run dev
```

React Router의 `Link`·`NavLink`로 전체 새로고침 없이 이동하며 뒤로·앞으로 가기를 지원합니다.

| 화면 | 주소 |
| --- | --- |
| 홈 | `/` |
| 대화 올리기 | `/form` |
| 내 위키 목록 | `/wikis` |
| 위키 홈·문서 목록 | `/wiki/:wikiId` |
| 위키 문서 | `/wiki/:wikiId/pages/:pagesId` |
| 문서 편집 | `/wiki/:wikiId/pages/:pagesId/edit` |
| 섹션 편집 | `/wiki/:wikiId/pages/:pagesId/edit?section=section-1` |
| 문서 제작 대기·완료 | `/wiki/:wikiId/generations/:jobId` |
| 대화 추가 | `/wiki/:wikiId/import` |


기존 `?page=...` 주소는 사용하지 않습니다.
Vite 개발·preview 서버는 위 주소를 직접 열거나 새로고침할 수 있습니다.
기존 개별 HTML 페이지는 사용하지 않습니다.

```sh
npm run lint
npm test
npm run build
npm run preview
```

`index.html`을 직접 여는 대신 개발·미리보기 서버를 사용해주세요.

### 백엔드 없이 제작 화면 보기

`npm run dev` 실행 후 `/wiki/demo/generations/demo?preview=PROCESSING`을 열면 예시 파일명과 데이터로 실제 제작 화면을 볼 수 있습니다. API 요청이나 상태 폴링은 실행하지 않습니다.

`preview` 값으로 `LOADING`(로딩), `PENDING`(대기), `PROCESSING`(제작 중), `COMPLETED`(완료), `FAILED`(실패)를 사용할 수 있습니다. 예를 들어 완료 화면은 `/wiki/demo/generations/demo?preview=COMPLETED`입니다.

이 기능은 개발 서버에서만 동작하며, 배포 빌드와 `npm run preview`에서는 적용되지 않습니다. 완료 화면의 위키 이동·URL 복사는 예시 ID(`demo`)를 사용하므로 실제 생성된 위키로 연결되지는 않습니다.

`PENDING`에서는 약 20초를 기준으로 원 그래프가 0%에서 95%까지 차오릅니다. 처음에는 주제 연결 단계를 표시하고, 10초 후 해당 단계를 체크하며 위키 만들기 단계로 넘어갑니다. 20초가 지나도 완료 응답이 없으면 95%에서 기다리며, 실제 `COMPLETED` 응답을 받아야 마지막 단계와 완료 화면을 표시합니다. 새로고침하면 예상 진행 시간은 다시 시작합니다.

## 문서 데이터와 주석

본문에 `[* 주석 내용]`을 입력하면 순서대로 번호가 붙고, 마우스·키보드로 주석 툴팁을 확인할 수 있습니다.

제목·본문·정보 항목은 입력 데이터에서만 가져옵니다. 여행 분류나 문서 안내 등 예시 데이터는 가져온 문서에 덧붙이지 않습니다.
문자열은 공백·줄바꿈·HTML 모양의 텍스트를 그대로 보존하며, HTML을 실행하지 않습니다.
목차와 본문은 같은 섹션 트리에서 번호와 링크를 생성합니다.

### JSON 구조

전체 예시는 [public/examples/wiki.json](public/examples/wiki.json)을 참고하세요. API 응답은 기존 변환 함수로 검증합니다.

```json
{
  "title": "문서 제목",
  "category": "EVENT",
  "content": "##개요\n첫 문단\n\n둘째 문단\n## 일정\n일정 본문"
}
```

| 필드 | 형식과 동작 |
| --- | --- |
| `title` | 필수 문자열, 1~100자. 문서 제목으로 표시합니다. |
| `category` | 선택 문자열. 제공되면 문서 하단에 분류로 표시합니다. |
| `content` | 필수 문자열. `##`로 시작하는 줄을 섹션 제목으로 사용합니다. 빈 문자열도 허용합니다. |

- `##` 뒤 공백 유무에 관계없이 제목을 인식합니다. `###` 등 다른 단계의 제목과 문장 중간의 `##`는 본문으로 유지합니다.
- 각 제목 다음부터 다음 `##` 제목 전까지의 문단·목록·줄바꿈을 한 섹션의 텍스트로 보존합니다. 빈 섹션과 마지막 섹션도 유지합니다.
- 첫 제목 앞의 내용은 문서 소개로 표시합니다. 제목이 없는 본문도 생략하지 않습니다.
- 섹션 ID는 순서대로 생성해 제목이 중복되거나 HTML 모양의 문자가 있어도 목차 링크가 충돌하지 않습니다.
- 외부 입력의 `description`, `sections`, `infobox`, `footnotes`, `references`는 현재 사용하지 않습니다. 기존 변환 코드는 `importWiki.js`에 주석 처리해 두었습니다.
- 섹션 제목은 `## 제목`만 사용하며, `== 제목 ==`와 `=== 제목 ===`는 일반 본문으로 표시합니다.
- `**굵게**`와 `~~취소선~~`을 표시하고, 줄 앞의 `- ` 또는 `* `는 목록으로, `> `는 대화 발췌로 표시합니다. 기존 `[* 직접 주석]` 처리는 유지합니다.
- 그 외 Markdown 서식은 원문으로 표시하며, 기본정보 표는 기존 InfoBox 변환 규칙을 따릅니다.

### 오류 처리와 보안

- API 응답의 JSON·필드 형식 오류는 화면에 안내합니다.
- JSON 입력과 API 본문은 최대 5MB, 섹션은 최대 1,000개까지 지원합니다. 초과하면 오류를 표시합니다. 대화 파일은 5MB를 초과하면 최근 대화만 남겨 업로드합니다.
- React 텍스트 렌더링을 사용하며 제목·분류·본문의 HTML을 실행하지 않습니다.

## 대화 업로드

제목과 파일을 입력한 뒤 **위키 만들기**를 누르면 `POST /wikis`로 위키를 만들고, 반환된 ID로 `POST /wikis/:wikiId/chats`를 호출합니다. 파일 선택·드래그만으로는 전송하지 않습니다.
5MB 이하 파일은 원본을, 초과 파일은 최근 대화만 남긴 파일을 `FormData`의 `file` 필드로 전송하며, 처리 중 파일 변경·중복 제출을 막습니다. 업로드 후 `POST /wikis/:wikiId/generations`를 호출하고 대기 화면으로 자동 이동합니다. 화면은 1초마다 작업을 조회하고, JSON 변환과 문서 저장이 끝나면 **다 제작되었습니다!** 문구와 **위키로 이동** 버튼을 표시합니다.
실패하면 입력을 유지하고 오류를 표시합니다. 위키 생성 후 파일 업로드만 실패한 경우 같은 ID로 재시도하여 위키를 중복 생성하지 않습니다. 새로고침하면 이 재시도 정보는 사라집니다.
실행 순서는 **위키 생성 → 대화 업로드 → 생성 요청 → 상태 조회**입니다. 서버와 AI 에이전트가 문서를 저장하며 프런트엔드는 상태만 조회합니다.
작업이 실패하면 **대화 다시 올리기**로 재시도할 수 있습니다. AI 에이전트 연결 오류는 서버에서 해결해야 합니다.
대화 올리기에서 `.txt` 또는 `.csv` 파일 하나를 선택하거나 끌어다 놓으면 파일명을 확인할 수 있습니다. 5MB(5 × 1024 × 1024바이트) 이하 파일은 그대로 전송합니다. 초과 파일은 `src/utils/trimChatText.js`(TXT) 또는 `src/utils/trimChatCsv.js`(CSV)에서 뒤쪽의 최근 메시지부터 5MB 이하로 남긴 뒤 UTF-8 파일로 전송합니다. 확장자를 유지하며 CSV는 `text/csv`로 전송합니다. 원본 파일은 수정하지 않으며 화면에 처리 전후 크기를 표시합니다.
카카오톡 내보내기의 시간 순서를 유지하며 머리말·날짜·여러 줄 메시지를 가능한 한 보존합니다. 메시지 하나가 한도를 넘으면 날짜·발신자와 내용의 끝부분을 남깁니다. 알 수 없는 형식은 뒤쪽의 줄을 기준으로 자릅니다.
CSV는 첫 행의 헤더와 최신 대화 행을 보존하며, 따옴표 안의 쉼표·개행·겹따옴표를 처리합니다. 최신 행 하나만으로 한도를 넘으면 날짜·발신자 열은 유지하고 마지막 열(메시지)의 끝부분을 남긴 뒤 CSV 형식으로 다시 감쌉니다. 헤더·날짜·발신자만으로 한도를 넘거나 초과 파일의 CSV 형식이 잘못된 경우 오류를 표시합니다.
UTF-8, BOM이 있는 UTF-16, EUC-KR 텍스트를 읽을 수 있습니다. 실제 카카오톡 내보내기 형식인지는 서버에서 검증합니다.
미리보기는 페이지 메모리에서 보관하며 새로고침하거나 페이지를 이동하면 사라집니다. 업로드 버튼을 눌러야 실제 서버로 전송합니다.

자르기 과정과 결과는 `node --test tests/trimChatText.test.js`로 확인할 수 있습니다. 작은 가상 대화의 원본·결과, 제거한 메시지, 처리 전후 바이트 수를 출력합니다. 실제 5MB 경계·인코딩·원본 보존은 `node --test tests/readChatFile.test.js`, 잘린 파일의 API 전송은 `node --test --test-name-pattern='upload' tests/api.test.js`로 검증합니다. 테스트는 실제 대화나 서버를 사용하지 않습니다.
CSV의 자르기 전후 내용과 바이트 수는 `node --test tests/trimChatCsv.test.js`로 확인할 수 있습니다.

## 백엔드 API

[Swagger 명세서](http://211.233.208.44/swagger/index.html#/)를 기준으로 `src/api/wikis.js`에서 API를 호출합니다. 백엔드 주소는 `http://211.233.208.44`입니다.

기본 API 경로는 `/api`입니다. `npm run dev` 및 `npm run preview`에서는 Vite 프록시가 `/api/wikis/...`를 백엔드의 `/wikis/...`로 전달합니다. 브라우저는 같은 origin으로 요청하므로 개발 중 CORS와 교차 사이트 쿠키 제한을 피할 수 있습니다. 쿠키는 `credentials: 'include'`로 전달하고 multipart의 Content-Type은 브라우저가 설정합니다.

`.env.example`의 `VITE_API_BASE_URL`로 API 주소를 바꿀 수 있으며 변경 후 서버 재시작·재빌드가 필요합니다. 외부 URL을 직접 지정하면 서버의 CORS·쿠키 정책이 이를 허용해야 하고, HTTPS 화면에서 HTTP API를 직접 호출하면 브라우저가 차단합니다.

API 오류는 서버의 `message`, `status`, `code`를 유지합니다. 프록시가 JSON이 아닌 오류를 반환해도 HTTP 상태를 안내합니다. 테스트는 Node 내장 기능으로 fetch를 대체하여 요청·응답 처리와 라우팅을 검증하며 실제 서버 데이터를 변경하지 않습니다.

| Method | 경로 | 호출 함수 |
| --- | --- | --- |
| POST | `/wikis` | `createWiki({ name, password? })` |
| GET | `/wikis/:wikiId` | `getWiki(wikiId)` |
| PATCH | `/wikis/:wikiId` | `updateWiki(wikiId, { name?, password? })` |
| POST | `/wikis/:wikiId/unlock` | `unlockWiki(wikiId, password)` |
| POST | `/wikis/:wikiId/chats` | `uploadChat(wikiId, file)` |
| GET | `/wikis/:wikiId/chats` | `getChats(wikiId)` |
| POST | `/wikis/:wikiId/generations` | `generatePages(wikiId, { chatIds, mode })` |
| GET | `/wikis/:wikiId/generations/:jobId` | `getGeneration(wikiId, jobId)` |
| GET | `/wikis/:wikiId/pages` | `getPages(wikiId)` |
| POST | `/wikis/:wikiId/pages` | `createPage(wikiId, { title, category, content })` |
| GET | `/wikis/:wikiId/pages/:pageId` | `getPage(wikiId, pageId)` |
| PATCH | `/wikis/:wikiId/pages/:pageId` | `updatePage(wikiId, pageId, { content, version })` |
| DELETE | `/wikis/:wikiId/pages/:pageId` | `deletePage(wikiId, pageId)` |

비밀번호가 있는 위키는 서버가 발급한 세션 쿠키로 접근합니다. 비밀번호 변경 시 기존 세션이 무효화됩니다. 문서 수정은 조회한 `version`을 보내며 충돌 시 입력을 유지합니다. AI 에이전트 전용 작업 상태 PATCH는 프런트엔드에서 호출하지 않습니다.

위키 홈 URL 복사는 현재 화면의 origin을 사용합니다. 서버가 응답하는 `url`의 도메인과 달라도 프런트엔드 경로(`/wiki/:wikiId`)로 공유합니다.
