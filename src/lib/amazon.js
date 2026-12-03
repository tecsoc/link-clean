export const AMAZON_STORES = new Set(['amazon.co.jp', 'amazon.com', 'amazon.co.uk', 'amazon.de', 'amazon.fr', 'amazon.it', 'amazon.es', 'amazon.ca', 'amazon.com.au', 'amazon.in']);
export const AMAZON_SHORT_HOSTS = new Set(['amzn.asia', 'amzn.to', 'amzn.eu', 'a.co']);
export const amazonStore = (host) => AMAZON_STORES.has(host.replace(/^www\./, '')) ? host.replace(/^www\./, '') : null;
