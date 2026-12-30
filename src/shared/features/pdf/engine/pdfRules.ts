// Whether the open PDF lets people annotate it. The library adds the permissions Moddue opens a PDF with to the file's own, so
// its answer alone would allow annotations in a PDF whose restrictions forbid them.
import { createCapabilityToken, definePlugin, useCapability } from '@embedpdf/react/runtime';
import { useAnnotation } from '@embedpdf/react/annotation';

const FileRules = createCapabilityToken<{ allowAnnotations(): boolean }>('pdf-rules');

export const pdfRulesPlugin = () => definePlugin({ id: 'pdf-rules', token: FileRules, scope: 'document',
  create: ctx => ({ api: { allowAnnotations: () => ctx.allows('doc.annotate.modify') } }) });

export function useCanAnnotate(): boolean {
  const annotation = useAnnotation();
  return useCapability(FileRules).allowAnnotations() && annotation.canCreate();
}
