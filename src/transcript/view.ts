import { formatClock } from "./format-clock.ts";
import type { Slide, Utterance } from "./transcript.ts";

/**
 * Draws utterances and slides into the transcript element of the page, in time order.
 * The user can click a speaker name and type a new one.
 *
 * Each utterance is: <p class="utterance"><span><time/><span class="speaker"/></span><span class="text"/></p>
 * Each slide is: <figure class="slide"><figcaption><time/></figcaption><img/></figure>
 */
export class TranscriptView {
  readonly #container: HTMLElement;
  /** The object URLs of the slide images, which the browser holds until they are revoked. */
  readonly #imageUrls: string[] = [];

  /** `onRenameSpeaker` runs when the user finishes editing a speaker name. */
  constructor(container: HTMLElement, onRenameSpeaker: (speaker: number, name: string) => void) {
    this.#container = container;

    container.addEventListener("keydown", (event) => {
      // Enter finishes the edit. Without this it would add a line break to the name.
      if (event.key === "Enter" && isSpeakerElement(event.target)) {
        event.preventDefault();
        event.target.blur();
      }
    });
    container.addEventListener("focusout", (event) => {
      if (isSpeakerElement(event.target)) {
        onRenameSpeaker(Number(event.target.dataset.speaker), event.target.textContent ?? "");
      }
    });
  }

  /** Adds the utterance, or redraws it when the page already shows it. */
  render(utterance: Utterance): void {
    this.#followEnd(() => this.#draw(utterance));
  }

  #draw(utterance: Utterance): void {
    const element = document.getElementById(elementId(utterance.id)) ?? this.#add(utterance);
    element.classList.toggle("interim", !utterance.isFinal);
    setText(element, "time", formatClock(utterance.startSeconds));
    setText(element, ".text", utterance.text);

    const speakerElement = element.querySelector<HTMLElement>(".speaker");
    if (speakerElement) {
      speakerElement.hidden = utterance.speaker === null;
      speakerElement.dataset.speaker = String(utterance.speaker);
      speakerElement.textContent = utterance.speakerName;
    }
  }

  /**
   * Makes a change to the transcript, and then scrolls to the end when the user was at the end before the change.
   * A user who scrolled up to read stays where they are.
   */
  #followEnd(change: () => void): void {
    const container = this.#container;
    const distanceFromEnd = container.scrollHeight - container.clientHeight - container.scrollTop;
    change();
    if (distanceFromEnd < END_MARGIN_PIXELS) container.scrollTop = container.scrollHeight;
  }

  remove(id: number): void {
    document.getElementById(elementId(id))?.remove();
  }

  addSlide({ seconds, image }: Slide): void {
    const url = URL.createObjectURL(image);
    this.#imageUrls.push(url);

    const time = document.createElement("time");
    time.textContent = formatClock(seconds);
    const caption = document.createElement("figcaption");
    caption.append(time);
    const picture = document.createElement("img");
    picture.src = url;
    picture.alt = `Slide at ${formatClock(seconds)}`;

    const element = document.createElement("figure");
    element.className = "slide";
    element.append(caption, picture);
    // The image has its height once it is decoded, so the scroll to the end lands below it.
    void picture
      .decode()
      .catch(() => {})
      .then(() => this.#followEnd(() => this.#insert(element, seconds)));
  }

  clear(): void {
    this.#container.replaceChildren();
    for (const url of this.#imageUrls.splice(0)) URL.revokeObjectURL(url);
  }

  /** Puts the element before the first one that starts later. Slides of a video can arrive before its text. */
  #insert(element: HTMLElement, seconds: number): void {
    element.dataset.seconds = String(seconds);
    const later = [...this.#container.children].find(
      (child) => child instanceof HTMLElement && Number(child.dataset.seconds) > seconds,
    );
    this.#container.insertBefore(element, later ?? null);
  }

  #add({ id, startSeconds }: Utterance): HTMLElement {
    const speaker = document.createElement("span");
    speaker.className = "speaker";
    speaker.contentEditable = "plaintext-only";
    speaker.spellcheck = false;
    speaker.title = "Rename this speaker";

    const heading = document.createElement("span");
    heading.className = "heading";
    heading.append(document.createElement("time"), speaker);

    const text = document.createElement("span");
    text.className = "text";

    const element = document.createElement("p");
    element.id = elementId(id);
    element.className = "utterance";
    element.append(heading, text);
    this.#insert(element, startSeconds);
    return element;
  }
}

/** The user counts as at the end of the transcript when they are within this distance of it. */
const END_MARGIN_PIXELS = 40;

function elementId(utteranceId: number): string {
  return `utterance-${utteranceId}`;
}

function setText(parent: HTMLElement, selector: string, text: string): void {
  const child = parent.querySelector(selector);
  if (child) child.textContent = text;
}

function isSpeakerElement(target: EventTarget | null): target is HTMLElement {
  return target instanceof HTMLElement && target.classList.contains("speaker");
}
