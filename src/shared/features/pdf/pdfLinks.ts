// Which links inside a PDF can be followed: web and email addresses, and places in the same PDF. Everything else a PDF can
// ask for, such as running a script, starting a program or opening a page of Moddue, is refused.
const outsideAddress = /^(?:https?:\/\/|mailto:|\/\/|www\.)/i;

export function canFollowLink(target: { kind: string; uri?: string }): boolean {
  if (target.kind === 'goto') return true;
  if (target.kind !== 'uri') return false;
  const address = target.uri?.trim() ?? '';
  if (!outsideAddress.test(address)) return false;
  // An address without a scheme opens on https.
  return URL.canParse(/^(?:https?|mailto):/i.test(address) ? address : `https://${address.replace(/^\/\//, '')}`);
}
