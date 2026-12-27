import { createElement, Fragment } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DirtyStatus, PaperDirtyProvider, PaperPreviewForm } from "@/components/admin/paper-dirty";

const labels = { pwUnsaved: "Unsaved changes", pwSaved: "All changes saved.", pwSaveFirst: "Save the draft first", pvLogo: "Logo", pvLogoDefault: "Default", pvLogoTop: "Top", pvLogoWatermark: "Watermark", pvLogoBoth: "Both", pvLogoNone: "None", pvDownload: "Download PDF", pvPreview: "Preview draft PDF" };

describe("paper saved state", () => {
  it("a clean paper shows the saved status and an enabled preview button", () => {
    const html = renderToStaticMarkup(createElement(PaperDirtyProvider, { labels }, createElement(Fragment, null, createElement(DirtyStatus), createElement(PaperPreviewForm, { action: "/x/pdf", approved: false }))));
    expect(html).toContain("All changes saved.");
    expect(html).toContain("Preview draft PDF");
    expect(html).not.toContain('disabled=""');
    expect(html).toContain('name="draft"');
  });
  it("an approved paper downloads the final PDF, not the draft", () => {
    const html = renderToStaticMarkup(createElement(PaperDirtyProvider, { labels }, createElement(PaperPreviewForm, { action: "/x/pdf", approved: true })));
    expect(html).toContain("Download PDF");
    expect(html).not.toContain('name="draft"');
  });
});
