/**
 * Back-compat shim: the product visual is now ProductLogo (admin
 * logo upload, round orange first-letter fallback). This file stays
 * so older imports keep working; new code imports ProductLogo.
 */
import ProductLogo from "./ProductLogo";

export { firstLetter } from "./ProductLogo";
export default ProductLogo;
