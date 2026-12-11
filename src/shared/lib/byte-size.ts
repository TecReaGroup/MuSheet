const BYTE_UNITS = ['B', 'KB', 'MB', 'GB', 'TB'];

export function formatByteSize(byteSize: number) {
  const exponent = byteSize === 0 ? 0 : Math.min(Math.floor(Math.log(byteSize) / Math.log(1024)), BYTE_UNITS.length - 1);
  const value = byteSize / 1024 ** exponent;
  return `${exponent === 0 ? value : value.toFixed(1)} ${BYTE_UNITS[exponent]}`;
}
