// Draw and guess na shabd: sahela, dori shakay eva
const WORDS = `
  apple, banana, mango, grapes, pineapple, watermelon, carrot, onion, tomato, chilli, corn, pizza, burger, samosa, ice cream,
  cake, egg, bread, popcorn, chocolate, tea, bottle, spoon, knife,
  cat, dog, cow, elephant, lion, monkey, snake, fish, peacock, parrot, duck, butterfly, spider, rabbit, horse, camel, giraffe,
  turtle, crocodile, octopus, ant, owl, penguin,
  sun, moon, star, cloud, rain, rainbow, umbrella, tree, flower, cactus, mountain, river, island, fire, volcano,
  house, temple, bridge, door, window, key, lock, chair, table, bed, fan, clock, stairs, candle, tent, swing, well,
  mobile, laptop, television, camera, book, pencil, scissors, bag, hat, shoes, glasses, shirt, ring, crown, gift, balloon, kite,
  bat, football, trophy, guitar, drum, ladder, hammer, magnet, anchor, map, flag, coin, battery, envelope, toothbrush,
  bicycle, car, bus, train, airplane, helicopter, rocket, boat, rickshaw, tractor, traffic light,
  eye, nose, ear, hand, heart, tooth, smile, baby, king, ghost, robot, snowman, pirate, mermaid
`
  .split(',')
  .map((word) => word.trim());

module.exports = WORDS;
