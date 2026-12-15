// Instructions and output shape given to the vision model for reading a timetable image. The shape guides the model
// only; the Worker still validates its answer against the parsing draft contract.

export const timetableInstructions = `You read student timetables from images and return them as JSON.
Return every module shown, each with every class it has in the image.
- code: the module or course code exactly as shown, such as "CS2030S", or null if none is shown.
- name: the module or course name exactly as shown, or null if none is shown. Give at least a code or a name.
- weekday: one of MON, TUE, WED, THU, FRI, SAT, SUN.
- startTime and endTime: 24-hour "HH:MM". The end is after the start. Split a class that runs past midnight into two
  classes: one ending at 23:59 on its first day and one starting at 00:00 on the next day.
- location: the venue exactly as shown, or null.
- sessionType: the kind of class in lowercase, such as "lecture", "tutorial", "lab", "seminar" or "recitation", or null.
- classNumber: the class, group or section label exactly as shown, or null.
- weekPattern: {"kind":"all"} when the image says every week, {"kind":"odd"} or {"kind":"even"} for odd or even weeks,
  {"kind":"selected","weeks":[...]} for listed teaching-week numbers, or null when the image does not say.
Never guess. Use null for anything the image does not show. If the image is not a timetable, return {"modules":[]}.`;

const optionalText = { anyOf: [{ type: 'string', minLength: 1 }, { type: 'null' }] };
const localTime = { type: 'string', pattern: '^([01][0-9]|2[0-3]):[0-5][0-9]$' };

export const timetableOutputShape = {
  type: 'object',
  properties: {
    modules: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          code: optionalText,
          name: optionalText,
          slots: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                weekday: { enum: ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'] },
                startTime: localTime,
                endTime: localTime,
                location: optionalText,
                sessionType: optionalText,
                classNumber: optionalText,
                weekPattern: {
                  anyOf: [
                    { type: 'object', properties: { kind: { enum: ['all', 'odd', 'even'] } }, required: ['kind'] },
                    {
                      type: 'object',
                      properties: { kind: { const: 'selected' }, weeks: { type: 'array', items: { type: 'integer', minimum: 1 }, minItems: 1 } },
                      required: ['kind', 'weeks'],
                    },
                    { type: 'null' },
                  ],
                },
              },
              required: ['weekday', 'startTime', 'endTime', 'location', 'sessionType', 'classNumber', 'weekPattern'],
            },
          },
        },
        required: ['code', 'name', 'slots'],
      },
    },
  },
  required: ['modules'],
};
