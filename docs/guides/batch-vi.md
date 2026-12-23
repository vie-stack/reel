# Video hàng loạt từ dữ liệu

[English](batch.md)

Một composition và một bảng dữ liệu, mỗi dòng một video, tạo ra một video cho mỗi dòng: một thẻ cho
mỗi sản phẩm, một lời chúc cho mỗi người, một báo cáo tuần cho mỗi nhóm. Composition cho biết dòng
dữ liệu được đổi những giá trị nào (input props và kiểu của chúng); bảng cung cấp các giá trị đó.
Chạy được từ dòng lệnh, trong CI, hoặc ngay trong trình duyệt với Reel Studio, không cần máy chủ.

## 1. Mẫu với các trường có kiểu

```ts
import { defineComposition } from "@js-stack/reel";
import { boolean, color, date, image, number, select, text, type PropsOf } from "@js-stack/reel/schema";

const schema = {
  name: text({ label: "Tên", required: true }),
  price: number({ min: 0 }),
  currency: select(["USD", "EUR", "VND"]),
  accent: color(),
  photo: image(),               // /photos/1.png trong public/, hoặc một địa chỉ https://
  available: date(),            // YYYY-MM-DD
  isNew: boolean({ label: "Mới" }),
};
const props: PropsOf<typeof schema> = {
  name: "Ghế gỗ sồi", price: 149, currency: "USD", accent: "#e76f51",
  photo: "/photos/3.png", available: "2027-01-15", isNew: true,
};

export default defineComposition({
  width: 1080, height: 1080, fps: 30, durationInFrames: 120, props, schema,
  setup(stage, p) {
    // p.name là chuỗi, p.price là số, p.currency là "USD" | "EUR" | "VND", p.isNew là boolean.
  },
});
```

`props` là giá trị mặc định (thẻ hiện gì khi không có dữ liệu); `schema` cho mỗi giá trị một kiểu.
`PropsOf<typeof schema>` đặt kiểu cho chúng trong TypeScript. `required: true` nghĩa là dòng nào
cũng phải điền. Xem [ví dụ thẻ sản phẩm](../../examples/product-cards/) đầy đủ.

## 2. Dữ liệu

Một file CSV có dòng tiêu đề, hoặc một mảng JSON các đối tượng, mỗi video một đối tượng:

```csv
name,tagline,price,currency,accent,photo,available,isNew
Oak side chair,"Solid wood, oiled by hand",149,USD,#e76f51,/photos/3.png,2027-01-15,yes
Bát gốm men lam,Gốm nung thủ công,"320,000",VND,2a9d8f,photos/1.png,2027-02-01,không
```

- Mỗi cột điền vào trường cùng tên hoặc cùng nhãn (không phân biệt hoa thường, dấu, khoảng trắng).
  Trường không có cột, hoặc ô trống, giữ giá trị mặc định; trường `required` khi đó là lỗi.
- CSV: dấu phẩy, chấm phẩy hoặc tab; dấu nháy kép nhân đôi bên trong nháy; xuống dòng bên trong
  nháy; UTF-8 (có BOM cũng được). JSON: một mảng, hoặc một đối tượng chứa mảng; giá trị lồng nhau
  thành chuỗi JSON.
- Giá trị được đọc như cách người ta viết: `1,234.5` và `3,5` là số; `yes`/`no`, `1`/`0`,
  `có`/`không` là đúng/sai; màu có hoặc không có `#`; lựa chọn viết hoa thường gì cũng được; ngày
  lấy từ ngày giờ; `photos/1.png` hiểu là `/photos/1.png`.

## 3. Từ dòng lệnh

```sh
reel check  scene.ts --data rows.csv --strict                          # mọi dòng: 0 lỗi, 0 cảnh báo
reel render scene.ts --data rows.csv --out out/cards --name '{n}-{name}.mp4'
```

Mỗi dòng được kiểm tra trước: giá trị sai kiểu, thiếu giá trị bắt buộc hay ảnh không tải được đều
được in ra kèm dòng và trường (`row 3, currency: "GBP" is not one of USD, EUR, VND`), và dòng đó bị
bỏ qua; các dòng khác vẫn render. `--name` điền `{trường}`, `{cột}` và `{n}` (số thứ tự dòng, `01`);
đuôi file (`.mp4`, `.webm`, `.gif`) chọn định dạng. Thư mục kết quả có các video và `batch.json`:
file, giá trị, lỗi, trạng thái và thời gian của từng dòng. Mã thoát là 1 khi có dòng bị bỏ qua hoặc
lỗi, để CI biết.

Các dòng render lần lượt trong một trình duyệt (khoảng 0,3 giây cho một thẻ 4 giây trên laptop);
`--concurrency 4` render bốn dòng cùng lúc. `--data` cũng nhận một địa chỉ `https://`.

### Trong GitHub Actions

```yaml
name: videos
on: { workflow_dispatch: {}, push: { paths: ["videos/**"] } }
jobs:
  render:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 22 }
      - run: npm ci                    # @js-stack/reel trong devDependencies
      - run: npx playwright install --with-deps chromium-headless-shell
      - run: npx reel check videos/scene.ts --data videos/rows.csv --strict
      - run: npx reel render videos/scene.ts --data videos/rows.csv --out out/videos
      - uses: actions/upload-artifact@v4
        with: { name: videos, path: out/videos }
```

## 4. Trong Reel Studio

Mở composition, rồi **Đầu vào** → **Video từ dữ liệu**. Ba bước:

1. **Dữ liệu**: dán CSV hoặc JSON, mở một file, hoặc tải từ một địa chỉ (trang đó phải cho phép
   trang khác đọc). Vài dòng đầu hiện thành bảng.
2. **Trường**: cột của mỗi trường, ghép theo tên; chọn cột khác, hoặc **Mặc định** để giữ giá trị
   của composition. Bên dưới là mọi lỗi theo dòng và trường, bằng lời dễ hiểu; mỗi ảnh được tải
   thử một lần.
3. **Render**: tên file (bắt đầu là `{n}-{name}`), định dạng (video, WebM, GIF) và nơi lưu: một
   **file zip** để tải về, một **thư mục** bạn chọn (khi trình duyệt cho phép ghi vào thư mục), hoặc,
   với `reel studio`, thư mục `out/batch/` của dự án. **Xuất tất cả** render lần lượt từng dòng
   bằng chính chức năng xuất của studio (WebCodecs trong trình duyệt); danh sách hiện tiến độ, thời
   gian hoặc lỗi của từng dòng. **Dừng** dừng sau dòng đang chạy, **Thử lại các dòng lỗi** render lại
   các dòng lỗi hoặc đã dừng, còn nút con mắt hiện một dòng trong trình phát, kèm nút sang dòng
   trước và sau.

Studio giữ dữ liệu, cách ghép cột, tên file và các dòng đã ghi vào thư mục hoặc dự án cho lần mở
sau: sau khi tải lại trang, **Tiếp tục** chỉ render phần còn lại (thư mục được kiểm tra lại xem đã
có những file nào). Trên điện thoại, ba bước mở thành một bảng trượt; xem trước một dòng và render
vẫn như vậy.

Dòng có lỗi không bao giờ được render; sửa trong dữ liệu rồi tải lại.
