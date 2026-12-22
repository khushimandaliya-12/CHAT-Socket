// Migrations mate common kaam.

// Navi column + foreign key, BE alag command ma: TiDB ek j ALTER ma banne sathe nathi leto (MySQL ma banne rit chale).
async function addForeignKeyColumn(queryInterface, table, column, { references, onDelete, onUpdate, ...definition }) {
  await queryInterface.addColumn(table, column, definition);
  await queryInterface.addConstraint(table, {
    type: 'foreign key',
    fields: [column],
    references: { table: references.model, field: references.key },
    onDelete,
    onUpdate,
  });
}

module.exports = { addForeignKeyColumn };
