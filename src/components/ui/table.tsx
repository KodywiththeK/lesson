"use client"

import * as React from "react"

import { cn } from "@/lib/utils"

/**
 * 767px 이하 카드 배치. 기본은 칸마다 한 줄(항목명 + 값)이다.
 * `compact`는 칸의 `mobile` 배치로 제목 줄과 3칸·2칸 묶음을 만든 짧은 카드다(globals.css).
 */
type TableMobileLayout = "default" | "compact"

function Table({
  className,
  mobileLayout = "default",
  ...props
}: React.ComponentProps<"table"> & { mobileLayout?: TableMobileLayout }) {
  return (
    <div
      data-slot="table-container"
      data-responsive-table=""
      data-mobile-layout={mobileLayout === "compact" ? "compact" : undefined}
      className="relative w-full overflow-x-auto"
    >
      <table
        data-slot="table"
        className={cn("w-full caption-bottom text-sm", className)}
        {...props}
      />
    </div>
  )
}

function TableHeader({ className, ...props }: React.ComponentProps<"thead">) {
  return (
    <thead
      data-slot="table-header"
      className={cn("bg-muted/60 [&_tr]:border-b", className)}
      {...props}
    />
  )
}

function TableBody({ className, ...props }: React.ComponentProps<"tbody">) {
  return (
    <tbody
      data-slot="table-body"
      className={cn("[&_tr:last-child]:border-0", className)}
      {...props}
    />
  )
}

function TableFooter({ className, ...props }: React.ComponentProps<"tfoot">) {
  return (
    <tfoot
      data-slot="table-footer"
      className={cn(
        "border-t bg-muted/50 font-medium [&>tr]:last:border-b-0",
        className
      )}
      {...props}
    />
  )
}

function TableRow({ className, ...props }: React.ComponentProps<"tr">) {
  return (
    <tr
      data-slot="table-row"
      className={cn(
        "border-b transition-colors hover:bg-accent/40 has-aria-expanded:bg-accent/40 data-[state=selected]:bg-muted",
        className
      )}
      {...props}
    />
  )
}

function TableHead({ className, ...props }: React.ComponentProps<"th">) {
  return (
    <th
      data-slot="table-head"
      className={cn(
        "h-11 px-4 text-left align-middle text-sm font-medium whitespace-nowrap text-muted-foreground [&:has([role=checkbox])]:pr-0 [&>[role=checkbox]]:translate-y-[2px]",
        className
      )}
      {...props}
    />
  )
}

/**
 * `compact` 카드에서 칸 자리. title·aside는 맨 윗줄(이름·상태), subtitle은 그 아래 보조 줄,
 * third·half는 한 줄에 3칸·2칸, full은 한 줄 전체다. title·subtitle·aside는 항목명을 숨긴다.
 */
type TableCellMobile = "title" | "subtitle" | "aside" | "third" | "half" | "full"

type TableCellProps = React.ComponentProps<"td"> & {
  label?: string
  mobile?: TableCellMobile
}

function TableCell({ className, label, mobile, ...props }: TableCellProps) {
  return (
    <td
      data-slot="table-cell"
      data-label={label}
      data-mobile={mobile}
      className={cn(
        "px-4 py-3 align-middle whitespace-nowrap [&:has([role=checkbox])]:pr-0 [&>[role=checkbox]]:translate-y-[2px]",
        className
      )}
      {...props}
    />
  )
}

function TableCaption({
  className,
  ...props
}: React.ComponentProps<"caption">) {
  return (
    <caption
      data-slot="table-caption"
      className={cn("mt-4 text-sm text-muted-foreground", className)}
      {...props}
    />
  )
}

export {
  Table,
  TableHeader,
  TableBody,
  TableFooter,
  TableHead,
  TableRow,
  TableCell,
  TableCaption,
}
