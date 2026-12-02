"use client";

import { FileDownIcon, FileSpreadsheetIcon } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { buttonVariants } from "@/shared/presentation/ui/button";
import { reportFilePath } from "./report-routes";

/** Excel and PDF of what the screen shows: the links carry the filters in the URL (D62). */
export function ReportExports({ slug }: { slug: string }) {
  const query = useSearchParams().toString();
  return (
    <div className="flex gap-2 print:hidden">
      <a
        href={reportFilePath(slug, "excel", query)}
        download
        className={buttonVariants({ variant: "outline" })}
      >
        <FileSpreadsheetIcon aria-hidden /> Excel
      </a>
      <a
        href={reportFilePath(slug, "pdf", query)}
        target="_blank"
        rel="noopener"
        className={buttonVariants({ variant: "outline" })}
      >
        <FileDownIcon aria-hidden /> PDF
      </a>
    </div>
  );
}
