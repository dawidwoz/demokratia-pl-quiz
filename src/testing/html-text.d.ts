/** Lets a spec read an HTML file as text: `import html from './x.html' with { loader: 'text' }`. */
declare module '*.html' {
  const text: string;
  export default text;
}
