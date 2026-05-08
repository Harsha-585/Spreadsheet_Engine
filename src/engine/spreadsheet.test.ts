/**
 * Quick standalone smoke tests. Run with: npx tsx src/engine/spreadsheet.test.ts
 *
 * Not wired into a test runner intentionally — keeps the dependency surface tiny.
 * Each scenario verifies a feature explicitly required by the task PDF.
 */
import { Spreadsheet, formatCellDisplay } from './spreadsheet';

let pass = 0;
let fail = 0;

function assertEq(label: string, actual: unknown, expected: unknown) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (ok) {
    pass++;
    console.log(`  ✓ ${label}`);
  } else {
    fail++;
    console.error(`  ✗ ${label}\n      expected: ${JSON.stringify(expected)}\n      actual:   ${JSON.stringify(actual)}`);
  }
}

function display(s: Spreadsheet, id: string): string {
  return formatCellDisplay(s.getCell(id));
}

console.log('\nScenario 1: basic propagation');
{
  const s = new Spreadsheet();
  s.setCell('A1', '5');
  s.setCell('B1', '=A1 + 3');
  s.setCell('C1', '=B1 * 2');
  assertEq('B1 == 8', display(s, 'B1'), '8');
  assertEq('C1 == 16', display(s, 'C1'), '16');
  s.setCell('A1', '10');
  assertEq('B1 == 13 after A1=10', display(s, 'B1'), '13');
  assertEq('C1 == 26 after A1=10', display(s, 'C1'), '26');
}

console.log('\nScenario 2: parentheses, precedence, division');
{
  const s = new Spreadsheet();
  s.setCell('C1', '6');
  s.setCell('D1', '4');
  s.setCell('E1', '=(C1+D1)/2');
  assertEq('E1 == 5', display(s, 'E1'), '5');
  s.setCell('F1', '=C1+D1/2');
  assertEq('F1 == 8 (precedence)', display(s, 'F1'), '8');
  s.setCell('G1', '=-C1+D1*2');
  assertEq('G1 == 2 (unary minus)', display(s, 'G1'), '2');
}

console.log('\nScenario 3: circular reference');
{
  const s = new Spreadsheet();
  s.setCell('A2', '=B2');
  s.setCell('B2', '=A2');
  assertEq('A2 #CIRCULAR', display(s, 'A2'), '#CIRCULAR');
  assertEq('B2 #CIRCULAR', display(s, 'B2'), '#CIRCULAR');
}

console.log('\nScenario 4: 3-cell cycle');
{
  const s = new Spreadsheet();
  s.setCell('A1', '=B1+1');
  s.setCell('B1', '=C1+1');
  s.setCell('C1', '=A1+1');
  assertEq('A1 #CIRCULAR', display(s, 'A1'), '#CIRCULAR');
  assertEq('B1 #CIRCULAR', display(s, 'B1'), '#CIRCULAR');
  assertEq('C1 #CIRCULAR', display(s, 'C1'), '#CIRCULAR');
  // breaking the cycle should heal everything
  s.setCell('C1', '5');
  assertEq('C1 healed == 5', display(s, 'C1'), '5');
  assertEq('B1 healed == 6', display(s, 'B1'), '6');
  assertEq('A1 healed == 7', display(s, 'A1'), '7');
}

console.log('\nScenario 5: malformed formula → #ERROR, others unaffected');
{
  const s = new Spreadsheet();
  s.setCell('A1', '5');
  s.setCell('B1', '=A1+3');
  s.setCell('C3', '=A1 +');
  assertEq('A1 still 5', display(s, 'A1'), '5');
  assertEq('B1 still 8', display(s, 'B1'), '8');
  assertEq('C3 #ERROR', display(s, 'C3'), '#ERROR');
}

console.log('\nScenario 6: divide by zero');
{
  const s = new Spreadsheet();
  s.setCell('A1', '10');
  s.setCell('B1', '0');
  s.setCell('C1', '=A1/B1');
  assertEq('C1 #DIV/0', display(s, 'C1'), '#DIV/0');
}

console.log('\nScenario 7: SUM, AVG, MIN, MAX, IF');
{
  const s = new Spreadsheet();
  s.setCell('A1', '1');
  s.setCell('A2', '2');
  s.setCell('A3', '3');
  s.setCell('A4', '4');
  s.setCell('B1', '=SUM(A1,A2,A3,A4)');
  s.setCell('B2', '=AVG(A1,A2,A3,A4)');
  s.setCell('B3', '=MIN(A1,A2,A3,A4)');
  s.setCell('B4', '=MAX(A1,A2,A3,A4)');
  s.setCell('B5', '=IF(A1, A2, A3)');
  s.setCell('B6', '=IF(0, A2, A3)');
  assertEq('SUM == 10', display(s, 'B1'), '10');
  assertEq('AVG == 2.5', display(s, 'B2'), '2.5');
  assertEq('MIN == 1', display(s, 'B3'), '1');
  assertEq('MAX == 4', display(s, 'B4'), '4');
  assertEq('IF truthy → A2', display(s, 'B5'), '2');
  assertEq('IF falsy → A3', display(s, 'B6'), '3');
}

console.log('\nScenario 8: text values pass through, numbers detected');
{
  const s = new Spreadsheet();
  s.setCell('A1', 'hello');
  s.setCell('A2', '42');
  assertEq('A1 stays text', display(s, 'A1'), 'hello');
  assertEq('A2 parsed number', display(s, 'A2'), '42');
}

console.log('\nScenario 9: dependency healing — cell becomes empty');
{
  const s = new Spreadsheet();
  s.setCell('A1', '5');
  s.setCell('B1', '=A1+10');
  assertEq('B1 == 15', display(s, 'B1'), '15');
  s.setCell('A1', '');
  assertEq('B1 == 10 after A1 cleared', display(s, 'B1'), '10');
}

console.log('\nScenario 10: large dependency chain (perf + correctness)');
{
  const s = new Spreadsheet();
  s.setCell('A1', '1');
  // chain: B1=A1+1, C1=B1+1, ... J1=I1+1
  const cols = ['B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'];
  let prev = 'A1';
  for (const c of cols) {
    s.setCell(`${c}1`, `=${prev}+1`);
    prev = `${c}1`;
  }
  assertEq('J1 == 10 (1+9)', display(s, 'J1'), '10');
  s.setCell('A1', '100');
  assertEq('J1 == 109 after A1=100', display(s, 'J1'), '109');
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) (globalThis as unknown as { process: { exit(c: number): void } }).process.exit(1);
