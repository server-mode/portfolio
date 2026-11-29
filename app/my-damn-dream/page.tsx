import type { Metadata } from "next";
import Dream from "@/components/dream";

export const metadata: Metadata = {
  title: "My Damn Dream — Nguyễn Hữu Huy",
  description:
    "Danh sách những món mình thật sự muốn mua, xếp như một trang thương mại điện tử — món đầu tiên: ThinkPad X210Ai.",
};

export default function DreamPage() {
  return <Dream />;
}
