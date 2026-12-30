import { parseBoardCsv } from '@/lib/admin/boardCsv';
import { ApiError, unwrap } from '@/lib/admin/errors';
import { adminRoute } from '@/lib/admin/route';
import { boardImportSchema } from '@/lib/admin/schemas';
import { DRAFT_YEAR } from '@/lib/draft/year';

const SHOWN_ERRORS = 8;

export const POST = adminRoute(
  boardImportSchema,
  async ({ supabase }, { csv, removePlaceholders }) => {
    const result = parseBoardCsv(csv);
    if (!result.ok) {
      const hidden = result.errors.length - SHOWN_ERRORS;
      throw new ApiError(
        400,
        [
          ...result.errors.slice(0, SHOWN_ERRORS),
          ...(hidden > 0 ? [`and ${hidden} more`] : []),
        ].join('\n'),
      );
    }
    const imported = unwrap(
      await supabase.rpc('import_prospects', {
        p_year: DRAFT_YEAR,
        p_rows: result.prospects,
        p_remove_placeholders: removePlaceholders,
      }),
    );
    return { imported };
  },
);
