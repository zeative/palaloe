import Papa from "papaparse";

/**
 * Downloads data as a CSV file using PapaParse
 * @param data Array of objects to export
 * @param filename Name of the file to download (without extension)
 */
export const exportToCSV = (data: object[], filename: string) => {
  if (!data || data.length === 0) {
    throw new Error("No data available to export");
  }

  // A name like "=HYPERLINK(…)" must not run when the file is opened in Excel.
  const csv = Papa.unparse(data, { escapeFormulae: true });

  // Create a blob from the CSV string
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });

  // Create a download link
  const link = document.createElement("a");
  if (link.download !== undefined) {
    const url = URL.createObjectURL(blob);
    link.setAttribute("href", url);
    link.setAttribute("download", `${filename}.csv`);
    link.style.visibility = "hidden";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }
};
