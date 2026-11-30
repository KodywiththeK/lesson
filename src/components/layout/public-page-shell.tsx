import Link from "next/link";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

import { AppFooter } from "./app-footer";
import { BrandLogo } from "./brand-logo";

/** 로그인 없이 여는 화면(약관·개인정보처리방침·메일 확인)의 공통 틀: 로고, 카드, 푸터. */
export function PublicPageShell({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <main className="min-h-screen bg-background px-4 py-6 sm:px-6">
      <div className={cn("mx-auto grid w-full max-w-3xl gap-6", className)}>
        <Link href="/" className="w-fit" aria-label="마디마디 홈">
          <BrandLogo className="w-32" />
        </Link>
        <article className="grid gap-6 rounded-xl border border-border bg-card p-5 shadow-card sm:p-8">{children}</article>
        <AppFooter />
      </div>
    </main>
  );
}
