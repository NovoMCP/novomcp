/**
 * The feedback form is off until a Web3Forms access key is set. The key is public
 * by design: it only lets a page send mail to the address it was made for.
 * See "The feedback form" in README.md.
 */
export const feedbackKey = () => process.env.DOCS_FEEDBACK_KEY?.trim() || undefined;
