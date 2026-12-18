import angular from 'angular';
import './list-factory';
import './ordered-set-factory';
import '../../services/image/usages';

jest.mock('angular', () => ({ default: jest.requireActual('angular') }));
jest.mock('rx', () => ({ default: jest.requireActual('rx') }));
jest.mock('moment', () => ({ default: jest.requireActual('moment') }));

describe('Immutable-backed services', () => {
    it('emits list changes but suppresses equal values', () => {
        const factory = angular.injector(['ng', 'data-structure.list-factory']).get('listFactory');
        const list = factory();
        const values = [];
        list.items$.subscribe(items => values.push(items.toJS()));

        list.set(0, 'a');
        list.set(0, 'a');
        list.set(0, 'b');

        expect(values).toEqual([[], ['a'], ['b']]);
    });

    it('emits ordered set changes but suppresses duplicate values', () => {
        const factory = angular.injector(['ng', 'data-structure.ordered-set-factory']).get('orderedSetFactory');
        const set = factory();
        const values = [];
        set.items$.subscribe(items => values.push(items.toJS()));

        set.add('a');
        set.add('a');
        set.add('b');

        expect(values).toEqual([[], ['a'], ['a', 'b']]);
    });

    it('converts usage data and derives its title', async () => {
        angular.module('kahuna.edits.service', []);
        const service = angular.injector(['ng', 'gr.image-usages.service']).get('imageUsagesService');
        const usage = { platform: 'digital', references: [{ type: 'frontend', name: 'Example' }] };
        const image = { usages: { getData: () => Promise.resolve([{ getData: () => Promise.resolve(usage) }]) } };
        const imageResource = { getData: () => Promise.resolve(image) };

        const result = await new Promise((resolve, reject) => {
            service.getUsages(imageResource).usages$.subscribe(resolve, reject);
        });

        expect(result.toJS()).toEqual([{ ...usage, title: 'Example' }]);
    });
});
