import { LedgerEngine } from '../ledgerEngine';
import { BolKhataStorage } from '../../storage/db';

/**
 * Test-only fixture builder (strictly inside __tests__ — app runtime starts completely empty).
 */
export function createTestLedger(referenceNow: Date = new Date('2026-11-27T11:00:00+05:30')): LedgerEngine {
  const storage = new BolKhataStorage({ memoryOnly: true });
  const ledger = new LedgerEngine(storage);

  ledger.addCustomer({
    id: 'cust_sajal',
    name: 'Sajal',
    phone: '919876543210',
    fatherOrSpouseName: 'S/o Rajesh Sharma',
    addressOrLandmark: 'Gali No. 2, Main Bazaar',
    identifierTag: 'Medical Store',
    preferredLang: 'hi-IN',
    optInReminders: true,
    pin: '1234',
  });
  ledger.addCustomer({
    id: 'cust_sujal',
    name: 'Sujal',
    phone: '919811223344',
    fatherOrSpouseName: 'S/o Vinod Gupta',
    addressOrLandmark: 'Nehru Nagar',
    identifierTag: 'Hardware Shop',
    preferredLang: 'hi-IN',
    optInReminders: true,
    pin: '2345',
  });
  ledger.addCustomer({
    id: 'cust_vikas',
    name: 'Vikas',
    phone: '919822334455',
    fatherOrSpouseName: 'S/o Prakash Verma',
    addressOrLandmark: 'Civil Lines',
    identifierTag: 'Bank Colony',
    preferredLang: 'en-IN',
    optInReminders: true,
    pin: '3456',
  });
  ledger.addCustomer({
    id: 'cust_ramesh',
    name: 'Ramesh',
    phone: '919833445566',
    fatherOrSpouseName: 'S/o Gopal Patil',
    addressOrLandmark: 'Shivaji Chowk',
    identifierTag: 'Dairy Wale',
    preferredLang: 'mr-IN',
    optInReminders: false,
    pin: '4567',
  });
  ledger.addCustomer({
    id: 'cust_zoya',
    name: 'Zoya',
    phone: '919844556677',
    fatherOrSpouseName: 'D/o Imran Khan',
    addressOrLandmark: 'Station Road',
    identifierTag: 'Tailor Shop',
    preferredLang: 'hi-IN',
    optInReminders: true,
    pin: '5678',
  });
  ledger.addCustomer({
    id: 'cust_karthik',
    name: 'Karthik',
    phone: '919855667788',
    fatherOrSpouseName: 'S/o Subramanian',
    addressOrLandmark: 'Temple Street',
    identifierTag: 'IT Park',
    preferredLang: 'ta-IN',
    optInReminders: true,
    pin: '6789',
  });
  ledger.addCustomer({
    id: 'cust_rahul_1',
    name: 'Rahul',
    phone: '919866112211',
    fatherOrSpouseName: 'S/o Mohan Lal',
    addressOrLandmark: 'Station Road',
    identifierTag: 'Auto Wale',
    preferredLang: 'hi-IN',
    optInReminders: true,
    pin: '7711',
  });
  ledger.addCustomer({
    id: 'cust_rahul_2',
    name: 'Rahul',
    phone: '919866334422',
    fatherOrSpouseName: 'S/o Dinesh Tiwari',
    addressOrLandmark: 'Gali No. 4, Mandir ke paas',
    identifierTag: 'Teacher Ji',
    preferredLang: 'hi-IN',
    optInReminders: true,
    pin: '7722',
  });

  ledger.addProduct({
    id: 'prod_chini',
    name: 'Chini',
    aliases: ['cheeni', 'sugar', 'shakkar', 'sakar', 'चीनी', 'शक्कर'],
    unit: 'kilo',
    pricePerUnit: 45,
    stockQty: 5,
    lowStockThreshold: 4,
  });
  ledger.addProduct({
    id: 'prod_atta',
    name: 'Atta',
    aliases: ['aata', 'flour', 'gehu atta', 'आटा'],
    unit: 'kilo',
    pricePerUnit: 40,
    stockQty: 25,
    lowStockThreshold: 5,
  });
  ledger.addProduct({
    id: 'prod_chawal',
    name: 'Chawal',
    aliases: ['chaval', 'rice', 'basmati', 'चावल'],
    unit: 'kilo',
    pricePerUnit: 65,
    stockQty: 18,
    lowStockThreshold: 5,
  });
  ledger.addProduct({
    id: 'prod_tel',
    name: 'Tel',
    aliases: ['oil', 'sarson tel', 'mustard oil', 'refined', 'तेल'],
    unit: 'litre',
    pricePerUnit: 150,
    stockQty: 6,
    lowStockThreshold: 3,
  });
  ledger.addProduct({
    id: 'prod_dal',
    name: 'Dal',
    aliases: ['daal', 'toor dal', 'arhar', 'lentils', 'दाल'],
    unit: 'kilo',
    pricePerUnit: 140,
    stockQty: 10,
    lowStockThreshold: 3,
  });
  ledger.addProduct({
    id: 'prod_chai',
    name: 'Chai Patti',
    aliases: ['chai', 'tea', 'patti', 'चाय', 'चाय पत्ती'],
    unit: 'packet',
    pricePerUnit: 120,
    stockQty: 4,
    lowStockThreshold: 3,
  });
  ledger.addProduct({
    id: 'prod_doodh',
    name: 'Doodh',
    aliases: ['dudh', 'milk', 'दूध'],
    unit: 'litre',
    pricePerUnit: 60,
    stockQty: 8,
    lowStockThreshold: 3,
  });

  const daysAgoIso = (days: number) =>
    new Date(referenceNow.getTime() - days * 24 * 60 * 60 * 1000).toISOString();

  ledger.recordTransaction({
    customerId: 'cust_sajal',
    type: 'UDHAR',
    amount: 1200,
    paymentType: 'UDHAR',
    rawTranscript: 'Sajal ke naam 1200 rupaye rashan udhar',
    timestamp: daysAgoIso(23),
  });
  ledger.recordTransaction({
    customerId: 'cust_sajal',
    type: 'JAMA',
    amount: 200,
    paymentType: 'CASH',
    rawTranscript: 'Sajal ne 200 rupaye cash jama kiye',
    timestamp: daysAgoIso(10),
  });
  ledger.recordTransaction({
    customerId: 'cust_vikas',
    type: 'UDHAR',
    amount: 650,
    paymentType: 'UDHAR',
    rawTranscript: 'Vikas ke naam 650 rupaye udhar',
    timestamp: daysAgoIso(16),
  });
  ledger.recordTransaction({
    customerId: 'cust_ramesh',
    type: 'UDHAR',
    amount: 500,
    paymentType: 'UDHAR',
    rawTranscript: 'Ramesh ke naam 500 rupaye udhar',
    timestamp: daysAgoIso(25),
  });

  return ledger;
}
