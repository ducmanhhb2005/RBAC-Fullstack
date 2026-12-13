# Kiểm thử RBAC T01–T24

Import `RBAC-T01-T24.postman_collection.json` và `RBAC-template.postman_environment.json` vào Postman.

Điền email và mật khẩu của bốn tài khoản thử vào environment trên máy cá nhân. Các biến gồm `adminEmail`, `adminPassword`, `managerEmail`, `managerPassword`, `auditorEmail`, `auditorPassword`, `memberEmail`, `memberPassword`. Không đưa giá trị thật vào Git.

Mặc định `baseUrl` là `https://rbac-fullstack.vercel.app/api/v1`. Collection chỉ cho phép địa chỉ này hoặc `http://127.0.0.1:3001/api/v1` để tránh gửi thông tin đăng nhập nhầm máy chủ.

Chạy toàn bộ collection bằng Collection Runner, chọn environment vừa điền, một iteration và giữ nguyên thứ tự ba thư mục.

1. Setup đăng nhập bốn vai trò, đọc ID và tạo dữ liệu thử.
2. T01–T24 kiểm tra API theo đề. T13, T15 và T17 gồm nhiều request để xác minh cả trình tự.
3. Cleanup xóa mềm tài khoản thử và xóa vai trò thử.

Tên và email dữ liệu thử có mã ngẫu nhiên theo từng lần chạy. Collection tạo ba tài khoản và một vai trò tùy chỉnh. T15 chỉ thu hồi vai trò của tài khoản thử vừa tạo, không thu hồi quyền của người dùng thật. T17 chỉ xóa tài khoản thử. Tài khoản xóa mềm vẫn được giữ trong MongoDB theo đặc tả.

T11 kiểm tra HTTP 400, `error.code = VALIDATION_ERROR` và `details[].issue = FIELD_NOT_ALLOWED`. FIELD_NOT_ALLOWED là issue của trường bị từ chối, không phải mã lỗi cấp cao của response.

Nếu dừng giữa chừng, các ID thử vẫn còn trong collection variables để phục vụ cleanup. Không chạy riêng thư mục T01–T24 khi chưa chạy Setup. Không chạy nhiều iteration song song.

Collection có 43 request khai báo, một số bước cleanup có thể được bỏ qua nếu tài khoản thử đã xóa ở T17. Số request hoặc assertion không bằng số ca nghiệp vụ. Kết quả 24 ca được tổng hợp từ toàn bộ các bước mang cùng mã Txx.

Collection và hướng dẫn được chuẩn bị với sự hỗ trợ của Codex. Kết quả phải được chạy và đối chiếu trên bản triển khai trước khi đưa vào báo cáo.
