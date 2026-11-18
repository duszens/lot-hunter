/** Strony udostępniania okazji (o/<slug>.html z podglądem dla Facebooka/Messengera). */
export const shareSlug = (dealId: string) => dealId.replace(/[^A-Za-z0-9-]+/g, '-').replace(/^-|-$/g, '');
