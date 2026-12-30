import { ROOT_URL } from '../utils/constants';
import { checkAndHandleAuthError } from '../utils/authErrorHandler';
import { getSession } from '../crypto/encryptionState';

const HOME_COUNTRY_FIELD = 'field_home_country';

const userRequest = async (method: 'GET' | 'PATCH', body?: unknown): Promise<any> => {
  const session = getSession();
  if (!session) throw new Error('Not signed in');
  const options: RequestInit = {
    method,
    headers: new Headers({
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'JWT-Authorization': `Bearer ${session.token}`,
    }),
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  };
  const response = await fetch(`${ROOT_URL}/user/${session.uid}?_format=json`, options);
  if (!response.ok) {
    await checkAndHandleAuthError(response, options);
    throw new Error(`HTTP ${response.status}`);
  }
  return response.json();
};

export const fetchHomeCountry = async (): Promise<string> =>
  (await userRequest('GET'))?.[HOME_COUNTRY_FIELD]?.[0]?.value || '';

export const saveHomeCountry = async (cc: string): Promise<void> => {
  await userRequest('PATCH', { [HOME_COUNTRY_FIELD]: cc ? [{ value: cc }] : [] });
};
