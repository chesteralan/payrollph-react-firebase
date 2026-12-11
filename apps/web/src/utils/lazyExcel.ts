// Lazily load ExcelJS so the ~900 kB library is only fetched when a user
// actually exports a report, keeping it out of the initial page chunks.
type ExcelJSModule = typeof import("exceljs");

let modulePromise: Promise<ExcelJSModule> | undefined;

export const loadExcelJS = (): Promise<ExcelJSModule> => {
  modulePromise ??= import("exceljs").then((module) => {
    // exceljs is CommonJS; Vite may expose the namespace via `default`.
    const interop = module as unknown as ExcelJSModule & {
      default?: ExcelJSModule;
    };
    return interop.default ?? interop;
  });
  return modulePromise;
};
