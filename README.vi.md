# dsh-model-per-mode

[English](README.md) · **Tiếng Việt**

Một **plugin** DeepSeek Harness (đóng gói dạng plugin bundle) gộp "vào plan mode"
và "đổi sang model hợp với mode đó" thành một thao tác — với bao nhiêu chế độ có
tên tuỳ bạn khai báo. Phần Host đứng một mình (lệnh `/mode`); kèm một phần client
tuỳ chọn thêm nút chọn mode **ở đầu ô nhập chat** (góc trái của dock composer),
không còn tranh chấp thanh tiêu đề với plugin khác.

Đã được liệt kê trên [DSH Plugin](https://dsh-plugin.org/). Dự án cho phép DSH Plugin liệt kê repo này và hiển thị thông tin plugin. Trước đây tên là `dsh-mode-model-link` — entry đang được đổi key, link cũ tự redirect.

![Đổi mode. Model đi theo.](assets/model-per-mode.vi.png)

[English illustration](assets/model-per-mode.png) · [English README](README.md)

```
/mode                → đảo plan ↔ build, rơi vào mode mặc định của cờ đó
/mode plan-cheap     → plan mode + model plan rẻ
/mode build-strong   → build mode + model build mạnh
/mode list           → liệt kê mọi mode, đánh dấu mặc định / đang dùng
```

Đổi mode từ bất kỳ đâu khác — chip Plan trong composer, `+ → Plan`, gõ `/plan`
hay `/plan off` — model đi theo luôn, nên hai thứ không bao giờ lệch nhau.
`/mode pin` lấy model đang chọn trong composer và biến nó thành mặc định của một
mode, ghi thẳng vào profile patch, áp dụng ngay, không cần restart.

## Dùng nhanh trong chat

Có ba bề mặt, cả ba đều đi qua cùng một Host plugin:

1. **Chip mode ở đầu ô nhập chat** (cần client bundle, mặc định
   `chipPlacement: composer`). Chip hiện mode đang dùng kèm chấm màu — xanh
   dương là plan, xanh lá là build — bấm vào mở popover **lên phía trên**, chia
   nhóm `plan` / `build`. Mỗi dòng hiện tên mode **kèm id** và bên dưới là model
   mà nó sẽ chuyển sang (`provider/model · effort`); mode đang dùng có `✓`, mode
   mặc định của cờ có nhãn `default`. Bấm một mode là vào đúng cờ plan/build *và*
   đổi model trong cùng một thao tác. `Esc` hoặc bấm ra ngoài để đóng. Nếu profile
   đặt `chipPlacement: header`, chip quay lại thanh tiêu đề; `both` hiện ở cả hai.
2. **`/mode` trong ô chat.** Lệnh cũng nằm trong `+` → Commands, nên profile không
   có client bundle vẫn dùng được. Gõ `/mode` để xem toàn bộ mode kèm id và model,
   hoặc `/mode help` để xem lại danh sách đó. Tên hiển thị cũng dùng được:
   `/mode Quick plan` chọn mode có tên *Quick plan* (`_`, `-`, `.` và dấu cách
   được coi như nhau, nên `quick_plan` cũng được).
3. **Settings → Mode & model** (cần client bundle). Cách chỉnh mode không cần sửa
   YAML: mỗi mode có tên hiển thị, provider, model, reasoning effort, nút
   `set default`; `+ Plan mode` / `+ Build mode` để thêm mode mới (tự sinh id),
   `✕` để xoá mode không phải mode cuối của cờ. Mọi thay đổi đều được kiểm tra qua
   `ctx.llm` rồi ghi vào profile patch qua `configEditor`, áp dụng ngay.

Các thao tác hay dùng:

| Bạn muốn | Gõ |
| --- | --- |
| Đảo plan ↔ build, theo model mặc định của mỗi cờ | `/mode` |
| Lượt suy nghĩ rẻ | `/mode plan-cheap` |
| Lượt lập kế hoạch mạnh | `/mode plan-deep` |
| Việc thường, nhanh | `/mode build-fast` |
| Việc thường, mạnh | `/mode build-strong` |
| Xem đang cấu hình những gì | `/mode list` (hoặc `/mode help`) |
| Chuyển bằng tên dễ đọc | `/mode Quick plan` |
| Nhận model vừa chọn trong composer làm mặc định | `/mode pin` |
| Đặt tên dễ đọc cho một mode | `/mode label plan-deep "Suy nghĩ sâu"` |
| Đổi hẳn id của mode | `/mode rename plan-deep brain` |

Đổi mode bằng đường khác cũng kéo model theo: chip **Plan** trong composer, `+` →
**Plan**, `/plan`, `/plan off`. Plugin nghe `session/event` loại `plan/mode` rồi
trỏ model về mode mặc định của cờ đó, nên không có chuyện plan mode mà chạy model
build (hoặc ngược lại).

Vài điểm tương thích nên biết:

- Khi cờ plan/build đổi, model về mode **mặc định** của cờ đó. Nếu phiên đang ở
  một mode có tên cùng cờ thì model được giữ nguyên — muốn đổi trong cùng cờ thì
  gõ `/mode <id>`.
- Phiên sub-agent / worker bị bỏ qua có chủ đích: chúng thừa hưởng route của phiên
  cha và không tự đổi model.
- `autoPin: true` mặc định **tắt**. Cứ để tắt khi đang so sánh model; bật lên thì
  mỗi lần chọn model bằng tay sẽ ghi đè profile patch.
- `/mode pin` và `/mode reset` ghi qua `configEditor`, áp dụng ngay — không cần
  restart. Mọi thứ còn lại chỉ được dựng lúc boot.
- Chip mặc định nằm trong slot composer nên không còn chung băng với
  `dsh-claude-style` / `dsh-design-studio`. Nếu bạn bật `header` (hoặc `both`),
  chip trên tiêu đề có `id: dsh-model-per-mode`, `order: -20` và vẫn chung sống
  được với chúng; không chiếm phím tắt nào (Shift+Tab vẫn của DSH).

## Giao diện

**Chip mode** nằm ở đầu ô nhập chat. Bấm vào mở popover chia nhóm `plan` /
`build`; mỗi dòng hiện tên và id của mode, route `provider/model · effort`, nhãn
`default` trên mode mặc định của cờ, kèm chấm màu tương ứng — xanh dương là plan,
xanh lá là build. Chọn một dòng là vào đúng cờ *và* dùng luôn model của mode đó.
Ảnh dưới chụp từ một staging instance cô lập (UI thật, không phải mock):

![Chip composer với popover mode đang mở](assets/ui-composer.png)

**Settings → Mode & model** là trình sửa các mode không cần đụng YAML. Mỗi dòng là
một mode: tên hiển thị, provider, model, reasoning effort, kèm `set default` và
`✕` bên phải. `+ Plan mode` / `+ Build mode` thêm mode với id tự sinh. Mỗi thay đổi
được kiểm tra qua `ctx.llm`, ghi vào profile patch qua `configEditor`, áp dụng
ngay — không cần restart. Hình dưới là bản mock HTML của trang đó (cùng các
trường, không có dữ liệu tài khoản):

![Cấu trúc Settings → Mode & model](assets/ui-settings-anatomy.png)

## Cài

Ba đường, chi tiết từng bước trong [AGENTS.md](AGENTS.md); bản ngắn:

```text
# agent chạy trong DSH (khuyên dùng)
plugin_manager({ action: "install_bundle",
  target: "git+https://github.com/Lean-Duong/dsh-model-per-mode.git#<commit>" })
```

```powershell
# CLI: cài xong phải thêm "dsh-model-per-mode" vào dsh.profile.bundles
dsh plugin --profile <profile> add "git+https://github.com/Lean-Duong/dsh-model-per-mode.git#<commit>"
```

**GUI:** Plugins → Discover → Custom plugin indexes → thêm
`https://raw.githubusercontent.com/Lean-Duong/dsh-model-per-mode/main/index.json`.

`<commit>` là SHA 40 ký tự ở `versions[0].source.commit` trong index đó — không
dùng `main`. Cài xong restart DSH một lần; row và command chỉ được dựng lúc boot.

## Cấu hình các mode

`cordis.patch.yml` đang đặt bốn mode ví dụ. Ghi đè row đó từ **profile patch của
bạn**, `$DSH_HOME/profiles/<profile>/cordis.patch.yml`:

```yaml
- id: model-per-mode
  config:
    modes:
      plan-deep:
        plan: true            # plan mode
        provider: opencode-go
        model: deepseek-v4-pro
        reasoningEffort: high
      plan-cheap:
        plan: true
        provider: opencode-go
        model: deepseek-v4.1-flash
      build-fast:
        plan: false           # build mode thường
        provider: opencode-go
        model: deepseek-v4.1-flash
        reasoningEffort: low
      build-strong:
        plan: false
        provider: opencode-go
        model: deepseek-v4-pro
        reasoningEffort: low
    defaultPlan: plan-deep    # không bắt buộc; mặc định là mode plan đầu tiên
    defaultBuild: build-fast  # không bắt buộc; mặc định là mode build đầu tiên
    chipPlacement: composer   # composer (mặc định), header, hoặc both
```

- **Id đặt tuỳ ý** (chữ, số, `.`, `_`, `-`) và là thứ `/mode <id>` nhận.
  Hai mode plan, năm mode build, hay mỗi cờ một mode đều được.
- **`label`** không bắt buộc, để hiển thị và cũng dùng để chọn: chip, `/mode list`
  và mọi câu trả lời hiện nó; `/mode` nhận cả tên này — chữ hoa/thường và
  `_`/`-`/`.`/dấu cách được coi như nhau, nên mode có nhãn `Quick plan` chọn được
  bằng `/mode Quick plan` lẫn `/mode quick_plan`. Id vẫn là khoá chính (`pin`,
  `rename`, `label` luôn nhận id; tên trùng thì bị từ chối). Đặt trong YAML, hoặc
  ngay trong chat: `/mode label <id> "Tên dễ đọc"` (xoá bằng
  `/mode label <id> -`). Đổi hẳn id thì dùng `/mode rename <id> <id-mới>` — mode
  chuyển sang khoá mới, `defaultPlan` / `defaultBuild` đi theo, phần còn lại giữ nguyên.
- **`plan`** xếp mode vào plan mode (`true`) hay build mode thường (`false`).
- **`reasoningEffort`** không bắt buộc, nhưng phải là effort model đó thật sự khai báo.
- **`defaultPlan` / `defaultBuild`** là nơi `/mode` trần và `/plan` trần rơi vào khi
  đổi cờ.
- **`chipPlacement`** quyết định chip client hiện ở đâu: `composer` (mặc định,
  đầu ô nhập chat), `header` (thanh tiêu đề như cũ) hoặc `both`. Giá trị khác bị
  từ chối.
- Route sai bị `/mode` từ chối trước khi ghi bất cứ thứ gì. Không muốn sửa YAML?
  Chọn model trong composer rồi `/mode pin <mode-id>`.

### Nâng cấp từ 1.0

Row hai khoá cũ vẫn chạy — nó được đọc thành hai mode `plan` và `build`:

```yaml
- id: model-per-mode
  config:
    plan:  { provider: p, model: m, reasoningEffort: high }
    build: { provider: p, model: m, reasoningEffort: low }
```

Lần `/mode pin` đầu tiên sẽ chuyển row đó sang dạng `modes`, để file patch chỉ còn
một dạng thay vì hai.

## Lệnh

| Lệnh | Tác dụng |
| --- | --- |
| `/mode` | Đảo plan ↔ build, rơi vào mode mặc định của cờ đó |
| `/mode <mode-id>` | Vào đúng cờ plan/build của mode đó và đổi sang model của nó |
| `/mode <tên hiển thị>` | Cũng được — `_`, `-`, `.` và dấu cách coi như nhau (vd `quick_plan`) |
| `/mode plan` / `/mode build` | Viết tắt cho mode mặc định của cờ |
| `/mode list` / `/mode help` | Mọi mode kèm id, model, effort, nhóm theo cờ, đánh dấu `default` / `current` |
| `/mode pin [<mode-id>]` | Lấy model đang chọn làm mặc định của mode đó (mặc định: mode đang dùng) |
| `/mode rename <id> <id-mới>` | Đổi id trong profile patch; mặc định đi theo, áp dụng ngay |
| `/mode label <id> <chữ>` | Đặt tên hiển thị cho mode (`-` để xoá); id vẫn dùng để chọn |
| `/mode reset` | Xoá pin, quay về mặc định của bundle |

Mọi lệnh đều kiểm route bằng `ctx.llm.resolveCallConfig` trước khi đổi, nên một
dòng config sai không thể đẩy route chết vào Session log. Mọi thứ được lưu dưới
dạng Session event (`plan/mode`, `model/selection`) — vì thế restart vẫn còn.

## Nút chọn mode và trang Settings (client bundle)

Khi profile nạp client bundle (`dsh.client` trong `package.json`), có thêm hai chỗ
(chip đi theo `chipPlacement`, mặc định `composer`):

- **Chip đầu ô chat** — hiện mode đang dùng; bấm vào popover mở lên phía trên, liệt
  kê mọi mode nhóm theo plan/build, mỗi dòng có tên mode **kèm id** và model nó trỏ
  tới (`provider/model · effort`), `✓` ở mode đang dùng, nhãn `default` ở mode mặc
  định của cờ. Với `chipPlacement: header` chip quay lại thanh tiêu đề; `both`
  hiện ở cả hai.
- **Settings → Mode & model** — mỗi cờ một thẻ, mỗi mode một dòng: tên hiển thị,
  provider, model, reasoning effort, `set default`, `✕` xoá. `+ Plan mode` /
  `+ Build mode` thêm mode với id tự sinh (`plan-custom-1`, …). Mọi control ghi qua
  Host plugin, mà Host kiểm tra route bằng `ctx.llm.resolveCallConfig` trước khi
  lưu, nên nhập sai được báo ngay tại chỗ và profile patch không bao giờ bị ghi
  route chết.

Cả hai nửa nói với API JSON nhỏ của plugin:

| Route | Việc |
| --- | --- |
| `GET /dsh-model-per-mode/api/state?session=<id>` | mode (tên, provider, model, effort), mặc định, mode đang dùng |
| `POST /dsh-model-per-mode/api/select` | `{ session, mode }` → áp dụng mode đó |
| `GET /dsh-model-per-mode/api/catalog` | provider kèm model profile này dùng được |
| `POST /dsh-model-per-mode/api/save` | `{ id, provider?, model?, reasoningEffort?, label? }` → đổi route/tên một mode |
| `POST /dsh-model-per-mode/api/add` | `{ plan, provider, model, reasoningEffort? }` → thêm mode, trả về id |
| `POST /dsh-model-per-mode/api/remove` | `{ id }` → xoá mode (từ chối nếu là mode cuối của cờ) |
| `POST /dsh-model-per-mode/api/default` | `{ id, plan }` → đặt làm mặc định của cờ |

Trình duyệt không tự đổi model: nó chỉ nhờ Host plugin, mà Host chạy đúng đường
`applyMode` như `/mode`. Profile không có client bundle chỉ mất cái chip và trang
settings — `/mode` vẫn làm được mọi thứ, và Web GUI vẫn liệt kê nó ở `+` → Commands.

## Cách dựng

Nửa Host là `index.js`: `cordis.patch.yml` thêm một row idle; plugin đăng ký `/mode`
qua `ctx.commands.register`, nghe `session/event` cho thay đổi `plan/mode` (hoãn
một microtask, vì Session còn đang publish), dùng `configEditor.edit` cho mọi lần
ghi config, và chỉ đăng ký các route JSON khi có service `webServer`. Nửa client là
`client.js`, một module viết tay đăng ký ba slot: nút chọn trong composer
(`conversation.input.left`, order -30), nút chọn trên tiêu đề (tuỳ chọn,
`conversation.session.header.utilities`, order -20) và trang settings
(`settings.section`, order 46, nhãn `Mode & model`).

`autoPin: true` trong row config là tuỳ chọn: model bạn chọn tay lúc đang ở một
mode sẽ thành mặc định của mode đó.

## Tương thích

`engines.dsh`: `>=0.2.2-rc.1 <0.3.0`. Plugin dùng `commands`,
`sessionProjections`, `agents`, `llm`, `session/event` và hai service tuỳ chọn
`configEditor`, `webServer`; client bundle dùng ba slot
`conversation.input.left`, `conversation.session.header.utilities` và
`settings.section`. Bản DSH minor mới
có thể cần rà lại các surface đó.

## Phát triển

```powershell
npm ci
npm test                          # test/mode.test.mjs, ctx giả lập cordis
node scripts/build-index.mjs       # sinh lại index.json từ git HEAD
node scripts/build-index.mjs --verify
```

`market.json` giữ phần chữ song ngữ mà index công bố; `scripts/build-index.mjs`
gắn version entry với commit phát hành và validate bằng `parseMarketIndex` của
chính DSH.

Ảnh bìa không phải ảnh chụp màn hình: nguồn là `assets/src/hero.html` (dùng token
thương hiệu DeepSeek ở `assets/src/tokens.css`), render ra
`assets/model-per-mode.png` ở 2×. Sửa HTML rồi render lại, đừng sửa PNG.

## Giấy phép

MIT © Lucian Duong
