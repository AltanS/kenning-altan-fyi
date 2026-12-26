import { createMemoryStore } from '#app/lib/store/memory';
import { describeStoreContract } from './store-contract';

describeStoreContract('the in-memory store', createMemoryStore);
