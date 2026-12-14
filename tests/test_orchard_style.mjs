import {test} from 'node:test';
import assert from 'node:assert/strict';
import {lookFromSearch} from '../lib/orchard-style.mjs';

test('the battlefield defaults to the painted look',()=>{
    assert.equal(lookFromSearch(''),'paint');
    assert.equal(lookFromSearch('?map=town'),'paint');
    assert.equal(lookFromSearch('?look=paint'),'paint');
});

test('?look=real restores the realistic look as a hidden backup',()=>{
    assert.equal(lookFromSearch('?look=real'),'real');
    assert.equal(lookFromSearch('?map=town&look=real'),'real');
});

test('an unknown look falls back to the painted default',()=>{
    assert.equal(lookFromSearch('?look=toon'),'paint');
    assert.equal(lookFromSearch('?look='),'paint');
    assert.equal(lookFromSearch(undefined),'paint');
});
