declare const htmlBrand: unique symbol;
type HtmlString = string & { readonly [htmlBrand]: true };
declare module "*.html" {
  const html: HtmlString;
  export default html;
}
