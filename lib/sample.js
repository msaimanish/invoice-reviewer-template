export const demoOrder = `line_id,sku,description,ordered_qty,unit_price,unit,currency
PO-001,,Stainless steel flange,50,100,ea,INR
PO-002,,Nitrile gloves,200,12,ea,INR
PO-003,,Stainless steel washer M10,100,8,ea,INR
PO-004,,Clear packing tape,24,75,ea,INR
PO-005,,Galvanized steel washer M10,100,7,ea,INR
`;

export const demoReceipts = `line_id,received_qty
PO-001,40
PO-002,200
PO-003,100
PO-004,24
PO-005,100
`;

export const demoInvoice = [
  { description: 'Stainless steel flange', quantity: '50', unitPrice: '120', unit: 'ea', currency: 'INR', page: 1 },
  { description: 'Nitrile gloves', quantity: '200', unitPrice: '12', unit: 'ea', currency: 'INR', page: 1 },
  { description: 'SS washer M10', quantity: '100', unitPrice: '8', unit: 'ea', currency: 'INR', page: 1 },
  { description: 'Clear packing tape', quantity: '24', unitPrice: '75', unit: 'ea', currency: 'INR', page: 1 }
];
