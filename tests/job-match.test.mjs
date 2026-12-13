import test from 'node:test';
import assert from 'node:assert/strict';
import {matchResume} from '../src/lib/core.mjs';

test('resume matching identifies strongest overlap and missing job skills',()=>{
 const result=matchResume('Java Spring Boot engineering leadership and Kafka delivery','Java Spring Boot Kafka Kubernetes AWS engineering leadership');
 assert.equal(result.bestMatch,'java');
 assert.ok(result.matched.includes('spring boot'));
 assert.ok(result.missing.includes('kubernetes'));
 assert.ok(result.missing.includes('aws'));
 assert.ok(result.score<100);
});

test('resume matching reports no missing skills when all detected requirements match',()=>{
 const result=matchResume('Java Spring Boot Kubernetes AWS','Java Spring Boot Kubernetes AWS');
 assert.equal(result.score,100);
 assert.deepEqual(result.missing,[]);
});
