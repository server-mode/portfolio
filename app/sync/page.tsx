import type { Metadata } from "next";
import SyncPanel from "@/components/sync-panel";

export const metadata: Metadata = {
  title: "Đồng bộ dữ liệu — Nguyễn Hữu Huy",
  description:
    "Đẩy dữ liệu portfolio từ trình duyệt lên database trên máy chủ, hoặc kéo bản mới nhất về máy này.",
  robots: { index: false, follow: false },
};

export default function SyncPage() {
  return <SyncPanel />;
}
