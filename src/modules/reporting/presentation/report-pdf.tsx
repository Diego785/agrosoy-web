import "server-only";
import { Text, View } from "@react-pdf/renderer";
import type { CompanyProfile } from "@/shared/domain/company-profile";
import { PDF_COLORS, PdfPage, pdfStyles } from "@/shared/presentation/pdf";
import { formatReportValue, isNumeric, type ReportColumn, type ReportResult } from "./report-table";

/** Column titles wrap between words, never inside one: "SIN / AGROQUÍMICOS". */
const wholeWords = (word: string) => [word];

/** Text columns take more room than figures. */
const flexOf = (column: ReportColumn) => (column.kind === "text" ? 2.2 : 1);

const inPdf = (column: ReportColumn) => !column.notInPdf;

/** A report on the company's letterhead (D62): what it covers under the title, then its tables. */
export function ReportPdf({
  title,
  result,
  company,
  landscape,
}: {
  title: string;
  result: ReportResult;
  company: CompanyProfile;
  landscape: boolean;
}) {
  return (
    <PdfPage
      title={title}
      subtitle={result.scope.join(" · ")}
      company={company}
      orientation={landscape ? "landscape" : "portrait"}
    >
      {result.sections.map((section, index) => (
        <View key={index} style={{ marginBottom: 14 }}>
          {section.title && (
            <Text style={[pdfStyles.bold, { fontSize: 10, color: PDF_COLORS.green, marginBottom: 4 }]}>
              {section.title}
            </Text>
          )}
          <View style={pdfStyles.table}>
            <View style={pdfStyles.headRow} fixed>
              {section.columns.filter(inPdf).map((column) => (
                <Text
                  key={column.key}
                  hyphenationCallback={wholeWords}
                  style={[
                    pdfStyles.headCell,
                    { flex: flexOf(column), paddingRight: 4 },
                    isNumeric(column.kind) ? pdfStyles.right : {},
                  ]}
                >
                  {column.label}
                </Text>
              ))}
            </View>
            {section.rows.length === 0 && (
              <View style={pdfStyles.row}>
                <Text style={pdfStyles.muted}>Sin datos con estos filtros.</Text>
              </View>
            )}
            {[...section.rows, ...(section.totals ? [section.totals] : [])].map((row, rowIndex) => {
              const isTotal = section.totals !== undefined && rowIndex === section.rows.length;
              return (
                <View key={rowIndex} style={isTotal ? pdfStyles.totalRow : pdfStyles.row} wrap={false}>
                  {section.columns.filter(inPdf).map((column) => (
                    <Text
                      key={column.key}
                      style={[
                        { flex: flexOf(column), paddingRight: 4 },
                        isNumeric(column.kind) ? pdfStyles.right : {},
                        isTotal ? pdfStyles.bold : {},
                      ]}
                    >
                      {isTotal && row[column.key] == null
                        ? ""
                        : formatReportValue(column.kind, row[column.key] ?? null)}
                    </Text>
                  ))}
                </View>
              );
            })}
          </View>
        </View>
      ))}
    </PdfPage>
  );
}
