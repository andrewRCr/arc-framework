/** remove HTTP user information from displayed addresses and transport diagnostics */
export function displayRemoteAddress(text: string): string {
  return text.replace(/(https?:\/\/)[^\s/?#"<>]*@/giu, "$1");
}
