/**
 * The reload hint and the last slash.
 *
 * A tab that was open over a deploy asks for route data in the old way. If the
 * server answers anything but the hint, that tab shows an error page to a reader
 * who only tapped a link.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { addressWithoutTrailingSlash, reloadTarget, type RequestAddress } from '#app/lib/shell/addresses';

const get = (path: string, search = ''): RequestAddress => ({ method: 'GET', path, search });

describe('reloadTarget', () => {
  it('sends route data of an app path to that path', () => {
    assert.equal(reloadTarget(get('/lists.data')), '/lists');
    assert.equal(reloadTarget(get('/lists/abc.data')), '/lists/abc');
    assert.equal(reloadTarget(get('/practice/session.data')), '/practice/session');
  });

  it('reads both forms of the start page', () => {
    assert.equal(reloadTarget(get('/_.data')), '/');
    assert.equal(reloadTarget(get('/_root.data')), '/');
  });

  it('keeps the query of the page and drops the list of routes', () => {
    assert.equal(reloadTarget(get('/_.data', '?q=Haus&from=de&_routes=root')), '/?q=Haus&from=de');
    assert.equal(reloadTarget(get('/review.data', '?entries=1%2C2&_routes=routes%2Freview')), '/review?entries=1%2C2');
  });

  it('sends every page that is asked for the old root, also a server page', () => {
    assert.equal(reloadTarget(get('/account.data', '?_routes=root')), '/account');
    assert.equal(reloadTarget(get('/legal/privacy.data', '?_routes=root%2Croutes%2F_public')), '/legal/privacy');
  });

  it('leaves route data of a server page alone when this build asks for it', () => {
    assert.equal(reloadTarget(get('/account.data')), null);
    assert.equal(reloadTarget(get('/account.data', '?_routes=routes%2Faccount')), null);
  });

  it('sends the form of an old Settings screen to the Settings screen', () => {
    assert.equal(reloadTarget({ method: 'POST', path: '/settings.data', search: '' }), '/settings');
  });

  it('never touches the form of a server page, a page or an API call', () => {
    assert.equal(reloadTarget({ method: 'POST', path: '/account.data', search: '' }), null);
    assert.equal(reloadTarget({ method: 'POST', path: '/settings', search: '' }), null);
    assert.equal(reloadTarget(get('/lists')), null);
    assert.equal(reloadTarget(get('/api/me')), null);
  });

  it('cannot be made to name another server', () => {
    assert.equal(reloadTarget(get('//evil.example.data', '?_routes=root')), '/evil.example');
    assert.equal(reloadTarget(get('/\\evil.example.data', '?_routes=root')), '/evil.example');
  });
});

describe('addressWithoutTrailingSlash', () => {
  it('drops the slash and keeps the query', () => {
    assert.equal(addressWithoutTrailingSlash(get('/lists/')), '/lists');
    assert.equal(addressWithoutTrailingSlash(get('/legal/privacy/', '?a=1')), '/legal/privacy?a=1');
  });

  it('leaves the start page, a clean path and a post alone', () => {
    assert.equal(addressWithoutTrailingSlash(get('/')), null);
    assert.equal(addressWithoutTrailingSlash(get('/lists')), null);
    assert.equal(addressWithoutTrailingSlash({ method: 'POST', path: '/lists/', search: '' }), null);
  });

  it('cannot be made to name another server', () => {
    assert.equal(addressWithoutTrailingSlash(get('//evil.example/')), '/evil.example');
    assert.equal(addressWithoutTrailingSlash(get('/\\evil.example/')), '/evil.example');
  });
});
