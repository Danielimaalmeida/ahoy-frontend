import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { PlanText } from './plan-text';

@Component({
  imports: [PlanText],
  template: `<ah-plan-text
    text="A placeholder is named (e.g. \`=350030@PORTO\`), as the note says"
  />`,
})
class Host {}

describe('PlanText', () => {
  it('adds no space around the code or the text next to it', async () => {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      'A placeholder is named (e.g. =350030@PORTO), as the note says'
    );
  });
});
