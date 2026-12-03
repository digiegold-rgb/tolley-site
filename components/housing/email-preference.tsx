import { CONSENT_TEXT } from '@/lib/acquisition/policy';
export function HousingEmailPreference(){return <label className="flex items-start gap-3 sm:col-span-2"><input type="checkbox" name="housingEmailUpdates" value="yes" className="mt-1"/><span>{CONSENT_TEXT} Requires an email address and confirmation through the email we send.</span></label>;}
