// Bundle just the shared browser runtime. Routes and client entries still
// use Remix's per-module import maps and independently cached fingerprints.
export { clientEntry, css, on, ref, run } from 'remix/component'
export { Fragment, jsx, jsxDEV, jsxs } from 'remix/component/jsx-runtime'
