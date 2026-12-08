# Fullstack RBAC

Ứng dụng mẫu quản lý người dùng và phân quyền RBAC theo đề Ex3.

## Cấu trúc

- `backend/`: Node.js, Express, Mongoose
- `frontend/index.html`: React CDN, Axios
- `backend/.env.example`: mẫu cấu hình; không chứa thông tin bí mật

## Chạy backend

1. Sao chép `.env.example` thành `.env`.
2. Điền `MONGODB_URI`, `JWT_SECRET`.
3. Chạy:

```bash
cd backend
npm install
npm run seed
npm start
```

API chạy tại `http://localhost:3001/api/v1`.

## Chạy frontend

Mở thư mục frontend bằng VS Code Live Server hoặc chạy:

```bash
cd frontend
python -m http.server 5500
```

Sau đó truy cập `http://127.0.0.1:5500`.

Tài khoản seed mặc định dùng mật khẩu `Admin@2026`:

- `20225000@sis.hust.edu.vn` - super-admin
- `quan.ly@sis.hust.edu.vn` - user-manager
- `kiem.toan@sis.hust.edu.vn` - auditor
- `thanhvien@sis.hust.edu.vn` - member
