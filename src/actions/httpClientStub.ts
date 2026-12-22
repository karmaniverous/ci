/**
 * Stands in for `@actions/http-client` in the action bundles.
 * `@actions/core` uses it only to fetch OIDC tokens, which no action here
 * does; leaving it out keeps an HTTP stack of over 1 MB out of each bundle.
 *
 * @module
 */
const refuse = (): never => {
  throw new Error('OIDC tokens are not available in this bundle');
};

export { refuse as BearerCredentialHandler, refuse as HttpClient };
