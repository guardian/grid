import angular from 'angular';
import './query';

jest.mock('angular', () => ({ default: jest.requireActual('angular') }));
jest.mock('moment', () => ({ default: jest.requireActual('moment') }));
jest.mock('../util/storage', () => ({}));
jest.mock('../components/gu-date-range/gu-date-range', () => ({ guDateRange: { name: 'test.guDateRange' } }));
jest.mock('./query.html', () => '');
jest.mock('./syntax/syntax', () => ({ syntax: { name: 'test.syntax' } }));
jest.mock('./structured-query/structured-query', () => ({ grStructuredQuery: { name: 'test.structuredQuery' } }));
jest.mock('../components/gr-sort-control/gr-sort-control', () => ({}));
jest.mock('../components/gr-sort-control/gr-extended-sort-control', () => ({}));
jest.mock('../components/gr-permissions-filter/gr-permissions-filter', () => ({}));
jest.mock('../components/gr-my-uploads/gr-my-uploads', () => ({}));
jest.mock('../services/telemetry', () => ({ sendTelemetryForQuery: jest.fn() }));
jest.mock('./structured-query/syntax', () => ({
  structureQuery: () => [],
  renderQuery: () => ''
}));
jest.mock('../components/gr-permissions-filter/gr-permissions-filter-config', () => ({
  permissionsOptions: () => [],
  permissionsDefaultOpt: () => 'allPermissions'
}));
jest.mock('../components/gr-permissions-filter/gr-permissions-filter-util', () => ({}));
jest.mock('../components/gr-sort-control/gr-sort-control-config', () => ({
  DefaultSortOption: { value: 'newest' },
  CollectionSortOption: { value: 'dateAddedToCollection' },
  HAS_DATE_TAKEN: 'has:dateTaken',
  TAKEN_SORT: 'taken'
}));

describe('search uploads filter during session loading', () => {
  let injector;
  let scope;
  let session;
  let state;
  let errors;
  let values;

  beforeAll(() => {
    [
      'test.guDateRange', 'test.syntax', 'test.structuredQuery', 'util.storage',
      'gr.sortControl', 'gr.extendedSortControl', 'gr.permissionsFilter', 'gr.myUploads'
    ].forEach(name => angular.module(name, []));
  });

  beforeEach(() => {
    window._clientConfig = { usePermissionsFilter: false };
    values = { isUploadedByMe: true };
    state = { go: jest.fn() };
    errors = jest.fn();
    angular.module('searchQueryTestConfig', [])
      .value('$exceptionHandler', errors)
      .value('$state', state)
      .value('$stateParams', { uploadedBy: 'other@example.com', query: '', nonFree: 'true' })
      .value('storage', {
        getJs: key => Object.prototype.hasOwnProperty.call(values, key) ? values[key] : null,
        setJs: (key, value) => { values[key] = value; }
      })
      .factory('mediaApi', ['$q', $q => {
        session = $q.defer();
        return { getSession: () => session.promise, canUserUpload: () => $q.when(true) };
      }]);
    injector = angular.injector(['ng', 'kahuna.search.query', 'searchQueryTestConfig']);
    scope = injector.get('$rootScope').$new();
  });

  afterEach(() => scope.$destroy());

  it('keeps another uploader in the URL until and after the session loads', () => {
    const ctrl = injector.get('$controller')('SearchQueryCtrl', { $scope: scope });
    scope.$digest();
    ctrl.filter.query = 'test';
    scope.$digest();

    expect(errors).not.toHaveBeenCalled();
    expect(ctrl.filter.uploadedBy).toBe('other@example.com');
    expect(values.isUploadedByMe).toBe(true);
    expect(state.go.mock.calls.every(([, params]) => params.uploadedBy === 'other@example.com')).toBe(true);

    session.resolve({ user: { email: 'me@example.com', permissions: {} } });
    scope.$digest();
    expect(errors).not.toHaveBeenCalled();
    expect(ctrl.filter.uploadedBy).toBe('other@example.com');
    expect(ctrl.filter.uploadedByMe).toBe(false);
    expect(values.isUploadedByMe).toBe(false);
  });

  it('recognises the current user after the session loads', () => {
    injector.get('$stateParams').uploadedBy = 'me@example.com';
    values.isUploadedByMe = false;
    const ctrl = injector.get('$controller')('SearchQueryCtrl', { $scope: scope });
    scope.$digest();
    ctrl.filter.query = 'test';
    scope.$digest();

    expect(errors).not.toHaveBeenCalled();
    session.resolve({ user: { email: 'me@example.com', permissions: {} } });
    scope.$digest();
    expect(errors).not.toHaveBeenCalled();
    expect(ctrl.filter.uploadedBy).toBe('me@example.com');
    expect(ctrl.filter.uploadedByMe).toBe(true);
    expect(values.isUploadedByMe).toBe(true);

    ctrl.filter.uploadedByMe = false;
    scope.$digest();
    expect(ctrl.filter.uploadedBy).toBeUndefined();
  });

  it('restores the saved preference when no uploader is specified', () => {
    injector.get('$stateParams').uploadedBy = undefined;
    const ctrl = injector.get('$controller')('SearchQueryCtrl', { $scope: scope });
    scope.$digest();
    ctrl.filter.query = 'test';
    scope.$digest();
    expect(values.isUploadedByMe).toBe(true);

    session.resolve({ user: { email: 'me@example.com', permissions: {} } });
    scope.$digest();
    expect(errors).not.toHaveBeenCalled();
    expect(ctrl.filter.uploadedBy).toBe('me@example.com');
    expect(ctrl.filter.uploadedByMe).toBe(true);
  });
});
