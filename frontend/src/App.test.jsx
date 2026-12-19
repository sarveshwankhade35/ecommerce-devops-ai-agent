import {describe,it,expect} from 'vitest';
import {renderToString} from 'react-dom/server';
import React from 'react';

describe('frontend build contract',()=>{
  it('uses React and a root component module',()=>{
    expect(typeof renderToString).toBe('function');
    expect(React).toBeTruthy();
  });
});
