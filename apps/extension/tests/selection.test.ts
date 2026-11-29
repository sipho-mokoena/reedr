// @vitest-environment jsdom
import { describe, expect, test } from "vite-plus/test";
import { isEditable } from "../src/content/selection.ts";

const text = (html: string, selector: string) => {
  document.body.innerHTML = html;
  return document.querySelector(selector)!.firstChild!;
};

describe("isEditable: no listen button for text being edited", () => {
  test("plain page text is not editable", () => {
    expect(isEditable(text("<p>Hello there</p>", "p"))).toBe(false);
  });

  test("text inside a contenteditable area (and its children) is", () => {
    expect(isEditable(text('<div contenteditable="true"><b>Draft</b></div>', "b"))).toBe(true);
    expect(isEditable(text('<div contenteditable=""><i>Draft</i></div>', "i"))).toBe(true);
    expect(isEditable(text('<div contenteditable="plaintext-only">Draft</div>', "div"))).toBe(true);
  });

  test("an island marked contenteditable=false inside an editor is not", () => {
    expect(
      isEditable(
        text('<div contenteditable="true"><span contenteditable="false">x</span></div>', "span"),
      ),
    ).toBe(false);
  });

  test("inputs and textareas are", () => {
    document.body.innerHTML = "<textarea>abc</textarea><input value=abc>";
    expect(isEditable(document.querySelector("textarea"))).toBe(true);
    expect(isEditable(document.querySelector("input"))).toBe(true);
  });

  test("no node, no button", () => {
    expect(isEditable(null)).toBe(false);
  });
});
