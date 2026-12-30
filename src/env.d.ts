// Non-JavaScript modules the Workers bundler understands.
declare module '*.wasm' {
  const module: WebAssembly.Module;
  export default module;
}
declare module '*.bin' {
  const data: ArrayBuffer;
  export default data;
}
// Only the part we use. The full types would clash with the browser's.
declare module 'cloudflare:workers' {
  export const env: Record<string, unknown>;
}
